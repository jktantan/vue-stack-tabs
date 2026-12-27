import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Stack } from '@/lib/model/TabModel'
import type { ITabItem, ITabPage } from '@/lib/model/TabModel'
import { decodeTabInfo } from '@/lib/utils/tabInfoEncoder'

const push = vi.fn()
const emit = vi.fn()
const evictPageCache = vi.fn()
const active = vi.fn()
let currentTab: ITabItem

const clonePageForTest = (page: ITabPage): ITabPage => ({
  ...page,
  query: page.query ? { ...page.query } : undefined
})

vi.mock('vue', async () => {
  const actual = await vi.importActual<typeof import('vue')>('vue')
  return {
    ...actual,
    getCurrentInstance: () => ({
      attrs: { tId: 'tab-1', pId: 'page-detail' },
      props: {}
    })
  }
})

vi.mock('vue-router', () => ({
  useRoute: () => ({ query: { __tab: 'encoded-tab' } }),
  useRouter: () => ({ push, replace: vi.fn() }),
  isNavigationFailure: (value: unknown) =>
    typeof value === 'object' && value !== null && 'type' in value
}))

vi.mock('@/lib/hooks/useTabPanel', () => ({
  default: () => ({
    getTab: () => currentTab,
    getTopPage: () => currentTab.pages.peek() ?? null,
    getPages: () => currentTab.pages.readonlyList(),
    appendPage: (_tabId: string, page: ITabPage) => currentTab.pages.push(page),
    popPages: (_tabId: string, steps: number) => {
      const popped: ITabPage[] = []
      for (let index = 0; index < steps; index++) {
        const page = currentTab.pages.pop()
        if (!page) break
        popped.push(page)
      }
      return popped
    },
    getPageSnapshot: () => currentTab.pages.list().map(clonePageForTest),
    replacePages: (_tabId: string, pages: readonly ITabPage[]) => {
      currentTab.pages.clear()
      for (const page of pages) currentTab.pages.push(clonePageForTest(page))
    },
    updatePage: (_tabId: string, pageId: string, patch: Partial<ITabPage>) => {
      const page = currentTab.pages.list().find((item) => item.id === pageId)
      if (!page) return false
      Object.assign(page, patch)
      return true
    },
    evictPageCache,
    addPageScroller: vi.fn(),
    setTabPending: vi.fn(),
    active
  })
}))

vi.mock('@/lib/hooks/useTabEventBus', () => ({
  TabEventType: {
    FORWARD: 'FORWARD',
    BACKWARD: 'BACKWARD'
  },
  useTabEmitter: () => ({ emit })
}))

describe('useTabRouter', () => {
  beforeEach(() => {
    vi.resetModules()
    push.mockReset()
    emit.mockReset()
    evictPageCache.mockReset()
    active.mockReset()
    currentTab = {
      id: 'tab-1',
      title: 'Tab',
      closable: true,
      refreshable: true,
      iframe: false,
      active: true,
      pages: new Stack([
        { id: 'page-root', tabId: 'tab-1', path: '/root', query: { __tab: 'encoded-tab' } },
        { id: 'page-detail', tabId: 'tab-1', path: '/detail', query: { __tab: 'encoded-tab' } }
      ])
    }
  })

  it('暴露当前页面上下文，兼容旧版 attrs 注入', async () => {
    const { default: useTabRouter } = await import('@/lib/hooks/useTabRouter')
    const router = useTabRouter()

    expect(router.tabId).toBe('tab-1')
    expect(router.pageId).toBe('page-detail')
  })

  it('backward 事务过期失败时清理本次弹出的缓存但不整栈回滚', async () => {
    const failure = { type: 'cancelled' }
    let rejectBackward!: (error: unknown) => void
    push
      .mockReturnValueOnce(
        new Promise((_, reject) => {
          rejectBackward = reject
        })
      )
      .mockResolvedValueOnce(undefined)

    const { default: useTabRouter } = await import('@/lib/hooks/useTabRouter')
    const router = useTabRouter()

    expect(router.backward(1)).toBe(true)
    router.forward({ path: '/newer' })
    await Promise.resolve()
    rejectBackward(failure)
    await Promise.resolve()
    await Promise.resolve()

    const pageIds = currentTab.pages.list().map((page) => page.id)
    expect(pageIds).toContain('page-root')
    expect(pageIds).not.toContain('page-detail')
    expect(evictPageCache).toHaveBeenCalledWith('page-detail')
  })

  it('forward optimistic page 保存 query 拷贝，不保留传入 to.query 引用', async () => {
    const { default: useTabRouter } = await import('@/lib/hooks/useTabRouter')
    const router = useTabRouter()
    const targetQuery = { filter: 'open' }

    router.forward({ path: '/detail-next', query: targetQuery })

    const pushedPage = currentTab.pages.peek()
    expect(pushedPage?.query).toEqual({ filter: 'open', __tab: expect.any(String) })
    expect(decodeTabInfo(String(pushedPage?.query?.__tab))).toMatchObject({
      id: 'tab-1',
      title: 'Tab'
    })
    expect(pushedPage?.query).not.toBe(targetQuery)

    targetQuery.filter = 'closed'
    expect(pushedPage?.query?.filter).toBe('open')
  })

  it('forward 忽略业务 query 中的 __tab，强制归属当前标签', async () => {
    const { default: useTabRouter } = await import('@/lib/hooks/useTabRouter')
    const router = useTabRouter()

    router.forward({ path: '/next', query: { __tab: 'other-tab', foo: '1' } })

    const route = push.mock.calls[0]?.[0]
    expect(route).toMatchObject({ path: '/next', query: { foo: '1' } })
    expect(decodeTabInfo(String(route.query.__tab))).toMatchObject({ id: 'tab-1', title: 'Tab' })
    expect(decodeTabInfo(String(currentTab.pages.peek()?.query?.__tab))).toMatchObject({
      id: 'tab-1',
      title: 'Tab'
    })
  })

  it('forward optimistic page 会浅拷贝 to.query 中的数组值', async () => {
    const { default: useTabRouter } = await import('@/lib/hooks/useTabRouter')
    const router = useTabRouter()
    const tags = ['a', 'b']

    router.forward({ path: '/detail-next', query: { tags } })

    const pushedPage = currentTab.pages.peek()
    expect(pushedPage?.query?.tags).toEqual(['a', 'b'])
    expect(pushedPage?.query?.tags).not.toBe(tags)

    if (Array.isArray(pushedPage?.query?.tags)) {
      pushedPage.query.tags.push('internal-only')
    }
    expect(tags).toEqual(['a', 'b'])
  })

  it('forward 使用导航时的标签元数据写入 __tab，而不是 setup 时的旧快照', async () => {
    const { default: useTabRouter } = await import('@/lib/hooks/useTabRouter')
    const router = useTabRouter()
    currentTab.title = '实时标题'

    router.forward({ path: '/renamed' })

    const route = push.mock.calls[0]?.[0]
    expect(decodeTabInfo(String(route.query.__tab))).toMatchObject({
      id: 'tab-1',
      title: '实时标题'
    })
    expect(decodeTabInfo(String(currentTab.pages.peek()?.query?.__tab))).toMatchObject({
      id: 'tab-1',
      title: '实时标题'
    })
  })

  it('backward 使用导航时的标签元数据写入 __tab，而不是 setup 时的旧快照', async () => {
    const { default: useTabRouter } = await import('@/lib/hooks/useTabRouter')
    const router = useTabRouter()
    currentTab.title = '后退后的标题'

    expect(router.backward(1)).toBe(true)

    const route = push.mock.calls[0]?.[0]
    expect(route.path).toBe('/root')
    expect(decodeTabInfo(String(route.query.__tab))).toMatchObject({
      id: 'tab-1',
      title: '后退后的标题'
    })
  })

  it('forward 保存并传递 hash，且同 path/query 的另一个 hash 仍作为新页面入栈', async () => {
    const { default: useTabRouter } = await import('@/lib/hooks/useTabRouter')
    const router = useTabRouter()

    router.forward({ path: '/detail', query: {}, hash: '#comments' })

    expect(push).toHaveBeenCalledTimes(1)
    expect(push.mock.calls[0]?.[0]).toMatchObject({
      path: '/detail',
      hash: '#comments'
    })
    expect(currentTab.pages.peek()).toMatchObject({
      path: '/detail',
      hash: '#comments',
      tabId: 'tab-1'
    })

    router.forward({ path: '/detail', query: {}, hash: '#comments' })
    expect(push).toHaveBeenCalledTimes(1)
  })

  it('forward 的 URL 与页面栈保存 hash，空的 hash 不写入页面', async () => {
    const { default: useTabRouter } = await import('@/lib/hooks/useTabRouter')
    const router = useTabRouter()

    router.forward({ path: '/detail-next', hash: '#section' })
    expect(push.mock.calls[0]?.[0]).toMatchObject({ path: '/detail-next', hash: '#section' })
    expect(currentTab.pages.peek()?.hash).toBe('#section')

    router.forward({ path: '/detail-empty', hash: '' })
    expect(push.mock.calls[1]?.[0]).toMatchObject({ path: '/detail-empty', query: {} })
    expect(push.mock.calls[1]?.[0]).toMatchObject({ hash: undefined })
    expect(currentTab.pages.peek()?.hash).toBeUndefined()
  })

  it('backward 恢复目标页面栈项的 hash 并传给 router.push', async () => {
    currentTab.pages = new Stack<ITabPage>([
      {
        id: 'page-root',
        tabId: 'tab-1',
        path: '/root',
        query: { __tab: 'encoded-tab' },
        hash: '#root-anchor'
      },
      {
        id: 'page-detail',
        tabId: 'tab-1',
        path: '/detail',
        query: { __tab: 'encoded-tab' },
        hash: '#detail-anchor'
      }
    ])
    const { default: useTabRouter } = await import('@/lib/hooks/useTabRouter')
    const router = useTabRouter()

    expect(router.backward(1)).toBe(true)

    expect(push).toHaveBeenCalledTimes(1)
    expect(push.mock.calls[0]?.[0]).toMatchObject({
      path: '/root',
      hash: '#root-anchor'
    })
    expect(currentTab.pages.peek()?.hash).toBe('#root-anchor')
  })

  it('backward 按字符串 URL 回退时会同时匹配 hash', async () => {
    currentTab.pages = new Stack<ITabPage>([
      {
        id: 'page-root',
        tabId: 'tab-1',
        path: '/root',
        hash: '#root-anchor'
      },
      {
        id: 'page-detail',
        tabId: 'tab-1',
        path: '/detail',
        hash: '#detail-anchor'
      }
    ])
    const { default: useTabRouter } = await import('@/lib/hooks/useTabRouter')
    const router = useTabRouter()

    expect(router.backward('/root#other')).toBe(false)
    expect(push).not.toHaveBeenCalled()

    expect(router.backward('/root#root-anchor')).toBe(true)
    expect(push).toHaveBeenCalledWith({
      path: '/root',
      query: { __tab: expect.any(String) },
      hash: '#root-anchor'
    })
  })
})
