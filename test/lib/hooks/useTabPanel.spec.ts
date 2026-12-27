/**
 * @vitest-environment happy-dom
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { RouteLocationNormalizedLoaded } from 'vue-router'
import type { DefineComponent } from 'vue'
import { decodeTabInfo, encodeTabInfo } from '@/lib/utils/tabInfoEncoder'
import type { ITabItem } from '@/lib/model/TabModel'

const push = vi.fn()
const replace = vi.fn()
const emit = vi.fn()

vi.mock('vue-router', () => ({
  useRouter: () => ({ push, replace, currentRoute: { value: { hash: '' } } }),
  isNavigationFailure: (value: unknown) =>
    typeof value === 'object' && value !== null && 'type' in value
}))

vi.mock('vue-i18n-lite', () => ({
  useI18n: () => ({ t: (key: string) => key })
}))

vi.mock('@/lib/hooks/useTabEventBus', () => ({
  TabEventType: {
    PAGE_LOADING: 'PAGE_LOADING',
    TAB_ACTIVE: 'TAB_ACTIVE',
    TAB_SCROLL_TO: 'TAB_SCROLL_TO',
    FORWARD: 'FORWARD',
    BACKWARD: 'BACKWARD',
    REFRESH_IFRAME_POSTMESSAGE: 'REFRESH_IFRAME_POSTMESSAGE'
  },
  useTabEmitter: () => ({ emit })
}))

function mockRoute(path: string, matchedPath?: string, hash = ''): RouteLocationNormalizedLoaded {
  return {
    path,
    matched: [{ path: matchedPath ?? path }] as RouteLocationNormalizedLoaded['matched'],
    query: {},
    params: {},
    hash,
    fullPath: path + hash,
    name: undefined,
    meta: {},
    redirectedFrom: undefined
  }
}

async function withRuntimeContext() {
  const contextModule = await import('@/lib/hooks/stackTabsContext')
  const active = contextModule.getActiveStackTabsRuntimeContext()
  if (active) contextModule.unregisterStackTabsRuntimeContext(active)

  const context = contextModule.createStackTabsRuntimeContext()
  contextModule.registerStackTabsRuntimeContext(context, { isProduction: false })

  return {
    context,
    cleanup: () => contextModule.unregisterStackTabsRuntimeContext(context)
  }
}

describe('normalizePathForCache', () => {
  it('当 matched.path 无尾斜杠且 route.path 有尾斜杠时，返回规范化 path', async () => {
    const { normalizePathForCache } = await import('@/lib/hooks/useTabPanel')
    const r = mockRoute('/dashboard/', '/dashboard')
    expect(normalizePathForCache(r)).toBe('/dashboard')
  })

  it('路径与 matched 一致时返回规范化 path', async () => {
    const { normalizePathForCache } = await import('@/lib/hooks/useTabPanel')
    const r = mockRoute('/home', '/home')
    expect(normalizePathForCache(r)).toBe('/home')
  })

  it('路径与 matched 不一致时返回原 path', async () => {
    const { normalizePathForCache } = await import('@/lib/hooks/useTabPanel')
    const r = mockRoute('/detail/1', '/detail/:id')
    expect(normalizePathForCache(r)).toBe('/detail/1')
  })
})

describe('useTabPanel', () => {
  beforeEach(() => {
    vi.resetModules()
    push.mockReset()
    replace.mockReset()
    emit.mockReset()
    window.sessionStorage.clear()
    push.mockResolvedValue(undefined)
    replace.mockResolvedValue(undefined)
  })

  it('initialize 忽略 defaultTabs path query 中的保留 __tab，保留普通 query', async () => {
    const runtime = await withRuntimeContext()
    const { default: useTabPanel } = await import('@/lib/hooks/useTabPanel')
    const panel = useTabPanel()

    panel.initialize([
      {
        id: 'default-tab',
        title: '默认页',
        path: '/home?__tab=attacker&foo=1'
      }
    ])

    const page = panel.tabs.value[0]?.pages.peek()
    expect(page?.query?.foo).toBe('1')
    expect(page?.query?.__tab).not.toBe('attacker')
    expect(decodeTabInfo(String(page?.query?.__tab))).toMatchObject({
      id: 'default-tab',
      title: '默认页'
    })

    panel.destroy()
    runtime.cleanup()
  })

  it('同 path 不同 query 会作为新页面入栈', async () => {
    const runtime = await withRuntimeContext()
    const { default: useTabPanel } = await import('@/lib/hooks/useTabPanel')
    const panel = useTabPanel()
    const __tab = encodeTabInfo({
      id: 'list',
      title: '列表',
      closable: true,
      refreshable: true,
      iframe: false
    })
    panel.initialize([{ id: 'list', title: '列表', path: '/list?page=1' }])

    panel.addPage(
      { ...mockRoute('/list'), fullPath: '/list?page=1', query: { page: '1', __tab } },
      {} as never
    )
    expect(panel.getPages('list')).toHaveLength(1)

    panel.addPage(
      { ...mockRoute('/list'), fullPath: '/list?page=2', query: { page: '2', __tab } },
      {} as never
    )

    const pages = panel.getPages('list')
    expect(pages).toHaveLength(2)
    expect(pages[0]?.query?.page).toBe('1')
    expect(pages[1]?.query?.page).toBe('2')

    panel.destroy()
    runtime.cleanup()
  })

  it('initialize 保留默认路径的 hash，addPage 仅在 hash 也一致时复用页面', async () => {
    const runtime = await withRuntimeContext()
    const { default: useTabPanel } = await import('@/lib/hooks/useTabPanel')
    const panel = useTabPanel()
    const __tab = encodeTabInfo({
      id: 'guide',
      title: '指南',
      closable: true,
      refreshable: true,
      iframe: false
    })
    panel.initialize([{ id: 'guide', title: '指南', path: '/guide#intro' }])

    expect(panel.getTopPage('guide')).toMatchObject({ path: '/guide', hash: '#intro' })

    panel.addPage(
      {
        ...mockRoute('/guide', undefined, '#intro'),
        fullPath: '/guide?__tab=x#intro',
        query: { __tab }
      },
      {} as never
    )
    expect(panel.getPages('guide')).toHaveLength(1)

    panel.addPage(
      {
        ...mockRoute('/guide', undefined, '#next'),
        fullPath: '/guide?__tab=x#next',
        query: { __tab }
      },
      {} as never
    )
    const pages = panel.getPages('guide')
    expect(pages).toHaveLength(2)
    expect(pages[0]?.hash).toBe('#intro')
    expect(pages[1]?.hash).toBe('#next')
    expect(pages[0]?.id).not.toBe(pages[1]?.id)

    panel.destroy()
    runtime.cleanup()
  })

  it('尾斜杠与无尾斜杠视为同一页面，不重复入栈', async () => {
    const runtime = await withRuntimeContext()
    const { default: useTabPanel } = await import('@/lib/hooks/useTabPanel')
    const panel = useTabPanel()
    const __tab = encodeTabInfo({
      id: 'list',
      title: '列表',
      closable: true,
      refreshable: true,
      iframe: false
    })
    panel.initialize([{ id: 'list', title: '列表', path: '/list/' }])

    expect(panel.getTopPage('list')?.path).toBe('/list')
    panel.addPage({ ...mockRoute('/list'), query: { __tab } }, {} as never)

    expect(panel.getPages('list')).toHaveLength(1)

    panel.destroy()
    runtime.cleanup()
  })

  it('同一运行时上下文复用同一套 panel API', async () => {
    const runtime = await withRuntimeContext()
    const { default: useTabPanel } = await import('@/lib/hooks/useTabPanel')
    const first = useTabPanel(runtime.context)
    const second = useTabPanel(runtime.context)

    expect(second).toBe(first)

    runtime.cleanup()
  })

  it('initialize 重复调用不会重复注册标签', async () => {
    const runtime = await withRuntimeContext()
    const { default: useTabPanel } = await import('@/lib/hooks/useTabPanel')
    const panel = useTabPanel()
    panel.initialize([{ id: 'first', title: '第一页', path: '/first' }])
    panel.initialize([{ id: 'second', title: '第二页', path: '/second' }])

    expect(panel.tabs.value.map((tab: ITabItem) => tab.id)).toEqual(['first'])

    panel.destroy()
    runtime.cleanup()
  })

  it('updateTabTitle 更新标签标题，标签不存在时返回 false', async () => {
    const runtime = await withRuntimeContext()
    const { default: useTabPanel } = await import('@/lib/hooks/useTabPanel')
    const panel = useTabPanel()
    panel.initialize([{ id: 'dynamic', title: '旧标题', path: '/dynamic' }])

    expect(panel.updateTabTitle('dynamic', '新标题')).toBe(true)
    expect(panel.tabs.value[0]?.title).toBe('新标题')
    expect(panel.updateTabTitle('missing', 'x')).toBe(false)

    panel.destroy()
    runtime.cleanup()
  })

  it('updateTabTitle 同步更新激活栈顶的 __tab，后续地址栏同步使用最新标题', async () => {
    const runtime = await withRuntimeContext()
    const { default: useTabPanel } = await import('@/lib/hooks/useTabPanel')
    const panel = useTabPanel()
    panel.initialize([{ id: 'dynamic', title: '旧标题', path: '/dynamic#intro' }])
    await panel.active('dynamic', false)
    replace.mockClear()

    expect(decodeTabInfo(String(panel.getTopPage('dynamic')?.query?.__tab)).title).toBe('旧标题')

    expect(panel.updateTabTitle('dynamic', '新标题')).toBe(true)

    const encoded = String(panel.getTopPage('dynamic')?.query?.__tab)
    expect(decodeTabInfo(encoded)).toMatchObject({ id: 'dynamic', title: '新标题' })
    expect(replace).toHaveBeenCalledWith(
      expect.objectContaining({
        path: '/dynamic',
        hash: '#intro',
        query: expect.objectContaining({ __tab: encoded })
      })
    )

    panel.destroy()
    runtime.cleanup()
  })

  it('moveTab 仅重排标签，不影响标签对象及其页面栈', async () => {
    const runtime = await withRuntimeContext()
    const { default: useTabPanel } = await import('@/lib/hooks/useTabPanel')
    const panel = useTabPanel()
    panel.initialize([
      { id: 'tab-1', title: '第一页', path: '/one' },
      { id: 'tab-2', title: '第二页', path: '/two' },
      { id: 'tab-3', title: '第三页', path: '/three' }
    ])
    const firstTab = panel.tabs.value[0]

    expect(panel.moveTab('tab-1', 2)).toBe(true)
    expect(panel.tabs.value.map((tab: ITabItem) => tab.id)).toEqual(['tab-2', 'tab-3', 'tab-1'])
    expect(panel.tabs.value[2]).toBe(firstTab)
    expect(panel.moveTab('tab-1', 2)).toBe(false)
    expect(panel.moveTab('missing', 0)).toBe(false)

    panel.destroy()
    runtime.cleanup()
  })

  it('homeTab 位于首位，且强制不可关闭', async () => {
    const runtime = await withRuntimeContext()
    const { default: useTabPanel } = await import('@/lib/hooks/useTabPanel')
    const panel = useTabPanel()

    panel.initialize([], { id: 'home', title: '首页', path: '/' })

    expect(panel.tabs.value[0]).toMatchObject({
      id: 'home',
      closable: false,
      pinned: true,
      active: false
    })
    expect(panel.removeTab('home')).toBe('home')

    panel.destroy()
    runtime.cleanup()
  })

  it('无 __tab 且没有标签承载路径时重定向到 home', async () => {
    const runtime = await withRuntimeContext()
    const { default: useTabPanel } = await import('@/lib/hooks/useTabPanel')
    const panel = useTabPanel()
    panel.initialize([], { id: 'home', title: '首页', path: '/' })

    panel.addPage(mockRoute('/unknown'), {} as never)

    expect(replace).toHaveBeenCalledTimes(1)
    const target = replace.mock.calls[0]?.[0] as {
      path: string
      query?: Record<string, unknown>
    }
    expect(target.path).toBe('/')
    expect(decodeTabInfo(String(target.query?.__tab)).id).toBe('home')
    expect(panel.tabs.value.map((tab: ITabItem) => tab.id)).toEqual(['home'])

    panel.destroy()
    runtime.cleanup()
  })

  it('无 __tab 但路径命中 defaultTabs 时归属该标签，不重定向 home', async () => {
    const runtime = await withRuntimeContext()
    const { default: useTabPanel } = await import('@/lib/hooks/useTabPanel')
    const panel = useTabPanel()
    panel.initialize([{ id: 'settings', title: '设置', path: '/settings' }], {
      id: 'home',
      title: '首页',
      path: '/'
    })

    panel.addPage(mockRoute('/settings'), {} as never)

    expect(replace).toHaveBeenCalledTimes(1)
    const target = replace.mock.calls[0]?.[0] as { path: string }
    expect(target.path).toBe('/settings')
    expect(panel.tabs.value.find((tab: ITabItem) => tab.active)?.id).toBe('settings')

    panel.destroy()
    runtime.cleanup()
  })

  it('无效 __tab 不重定向 home，仍创建独立兜底标签', async () => {
    const runtime = await withRuntimeContext()
    const { default: useTabPanel } = await import('@/lib/hooks/useTabPanel')
    const panel = useTabPanel()
    panel.initialize([], { id: 'home', title: '首页', path: '/' })

    panel.addPage({ ...mockRoute('/other'), query: { __tab: 'invalid' } }, {} as never)

    expect(replace).not.toHaveBeenCalled()
    expect(panel.tabs.value).toHaveLength(2)
    expect(panel.tabs.value[1]?.title).toBe('VueStackTab.undefined')

    panel.destroy()
    runtime.cleanup()
  })

  it('initialize 恢复 session iframe tab 时清洗非法 url', async () => {
    const runtime = await withRuntimeContext()
    const { Stack } = await import('@/lib/model/TabModel')
    const { default: useTabPanel } = await import('@/lib/hooks/useTabPanel')
    const panel = useTabPanel()
    window.sessionStorage.setItem(
      'stacktab-active-tab',
      JSON.stringify({
        id: 'restored-tab',
        title: '恢复页',
        closable: true,
        refreshable: true,
        iframe: true,
        active: true,
        url: 'javascript:void(0)',
        pages: new Stack([{ id: 'restored-page', tabId: 'restored-tab', path: '/iframe' }])
      })
    )

    panel.initialize([])

    expect(panel.tabs.value.find((tab: ITabItem) => tab.id === 'restored-tab')?.url).toBe(
      'about:blank'
    )

    panel.destroy()
    runtime.cleanup()
  })

  it('initialize 忽略损坏的 session 并清理存储', async () => {
    const runtime = await withRuntimeContext()
    const { default: useTabPanel } = await import('@/lib/hooks/useTabPanel')
    const panel = useTabPanel()
    window.sessionStorage.setItem('stacktab-active-tab', '{invalid-json')

    expect(() => panel.initialize([])).not.toThrow()
    expect(panel.tabs.value).toEqual([])
    expect(window.sessionStorage.getItem('stacktab-active-tab')).toBeNull()

    panel.destroy()
    runtime.cleanup()
  })

  it('session 恢复的标签与当前路由不一致时，首屏路由归属到 path 匹配的默认标签', async () => {
    const runtime = await withRuntimeContext()
    const { Stack } = await import('@/lib/model/TabModel')
    const { default: useTabPanel } = await import('@/lib/hooks/useTabPanel')
    const panel = useTabPanel()

    // 上次会话停留在 /form（重新加载后 URL 上没有 hash，首屏路由是 /）
    window.sessionStorage.setItem(
      'stacktab-active-tab',
      JSON.stringify({
        id: 'form',
        title: '表单',
        closable: true,
        refreshable: true,
        iframe: false,
        iframeRefreshMode: 'postMessage',
        url: 'about:blank',
        active: true,
        pages: new Stack([{ id: 'form-page', tabId: 'form', path: '/form', query: {} }])
      })
    )

    panel.initialize([{ id: 'home', title: '首页', path: '/' }])
    panel.addPage(mockRoute('/'), {} as never)

    expect(panel.tabs.value.map((tab: ITabItem) => tab.id)).toEqual(['home', 'form'])
    expect(panel.tabs.value.find((tab: ITabItem) => tab.active)?.id).toBe('home')
    expect(panel.tabs.value.some((tab: ITabItem) => tab.title === 'VueStackTab.undefined')).toBe(
      false
    )

    panel.destroy()
    runtime.cleanup()
  })

  it('无效 __tab 不会创建空 id 标签', async () => {
    const runtime = await withRuntimeContext()
    const { default: useTabPanel } = await import('@/lib/hooks/useTabPanel')
    const panel = useTabPanel()
    const route = {
      ...mockRoute('/invalid-tab-info'),
      query: { __tab: 'invalid-tab-info' }
    }

    panel.addPage(route, {} as never)

    expect(panel.tabs.value).toHaveLength(1)
    expect(panel.tabs.value[0]?.id).not.toBe('')

    panel.destroy()
    runtime.cleanup()
  })

  it('从路由 __src 创建 iframe tab 时清洗非法 url', async () => {
    const runtime = await withRuntimeContext()
    const { encodeTabInfo } = await import('@/lib/utils/tabInfoEncoder')
    const { default: useTabPanel } = await import('@/lib/hooks/useTabPanel')
    const panel = useTabPanel()
    const route = {
      ...mockRoute('/iframe'),
      query: {
        __tab: encodeTabInfo({ id: 'iframe-tab', title: 'Iframe', iframe: true }),
        __src: encodeURIComponent('javascript:void(0)')
      }
    }

    panel.addPage(route, {} as never)

    expect(panel.tabs.value.find((tab: ITabItem) => tab.id === 'iframe-tab')?.url).toBe(
      'about:blank'
    )

    panel.destroy()
    runtime.cleanup()
  })

  it('从路由 malformed __src 创建 iframe tab 时降级为 about:blank', async () => {
    const runtime = await withRuntimeContext()
    const { encodeTabInfo } = await import('@/lib/utils/tabInfoEncoder')
    const { default: useTabPanel } = await import('@/lib/hooks/useTabPanel')
    const panel = useTabPanel()
    const route = {
      ...mockRoute('/iframe'),
      query: {
        __tab: encodeTabInfo({ id: 'iframe-malformed-src', title: 'Iframe', iframe: true }),
        __src: '%E0%A4%A'
      }
    }

    expect(() => panel.addPage(route, {} as never)).not.toThrow()
    expect(panel.tabs.value.find((tab: ITabItem) => tab.id === 'iframe-malformed-src')?.url).toBe(
      'about:blank'
    )

    panel.destroy()
    runtime.cleanup()
  })

  it('renewTab 返回的回滚函数会恢复 pages、cache 与 component', async () => {
    const runtime = await withRuntimeContext()
    const { defineComponent } = await import('vue')
    const { default: useTabPanel } = await import('@/lib/hooks/useTabPanel')
    const panel = useTabPanel()
    const component = defineComponent({
      name: 'RenewRollbackComponent',
      setup: () => () => null
    }) as DefineComponent

    panel.initialize([{ id: 'tab-1', title: '第一页', path: '/one' }])
    const page = panel.tabs.value[0]?.pages.peek()
    expect(page).toBeTruthy()
    panel.addComponent(page!.id, component)

    const rollback = panel.renewTab({ id: 'tab-1', title: '第一页', path: '/two' })

    expect(panel.tabs.value[0]?.pages.isEmpty()).toBe(true)
    expect(panel.caches.value).not.toContain(page!.id)
    expect(panel.getComponent(page!.id)).toBeUndefined()

    rollback?.()

    expect(panel.tabs.value[0]?.pages.peek()?.id).toBe(page!.id)
    expect(panel.caches.value).toContain(page!.id)
    expect(panel.getComponent(page!.id)).toBe(component)

    panel.destroy()
    runtime.cleanup()
  })

  it('active 已是激活标签时发出 TAB_SCROLL_TO，且不重复导航', async () => {
    const runtime = await withRuntimeContext()
    const { default: useTabPanel } = await import('@/lib/hooks/useTabPanel')
    const panel = useTabPanel()

    panel.initialize([{ id: 'tab-1', title: '第一页', path: '/one' }])
    await panel.active('tab-1', false)
    emit.mockClear()
    push.mockClear()

    await panel.active('tab-1')

    expect(emit).toHaveBeenCalledWith('TAB_SCROLL_TO', { id: 'tab-1' })
    expect(push).not.toHaveBeenCalled()

    panel.destroy()
    runtime.cleanup()
  })

  it('active 切回已激活过的标签时恢复栈顶页面的 hash', async () => {
    const runtime = await withRuntimeContext()
    const { default: useTabPanel } = await import('@/lib/hooks/useTabPanel')
    const panel = useTabPanel()
    panel.initialize([
      { id: 'tab-1', title: '第一页', path: '/one#section' },
      { id: 'tab-2', title: '第二页', path: '/two' }
    ])
    await panel.active('tab-2', false)
    push.mockClear()
    push.mockResolvedValue(undefined)

    await panel.active('tab-1')

    expect(push).toHaveBeenCalledTimes(1)
    expect(push.mock.calls[0]?.[0]).toMatchObject({ path: '/one', hash: '#section' })

    panel.destroy()
    runtime.cleanup()
  })

  it('active 路由导航失败时回滚 active 状态与 session', async () => {
    const runtime = await withRuntimeContext()
    const failure = { type: 'aborted' }
    const { default: useTabPanel } = await import('@/lib/hooks/useTabPanel')
    const panel = useTabPanel()

    panel.initialize([
      { id: 'tab-1', title: '第一页', path: '/one' },
      { id: 'tab-2', title: '第二页', path: '/two' }
    ])
    await panel.active('tab-1', false)
    push.mockResolvedValue(failure)

    await expect(panel.active('tab-2')).rejects.toBe(failure)

    expect(panel.tabs.value.find((tab: ITabItem) => tab.id === 'tab-1')?.active).toBe(true)
    expect(panel.tabs.value.find((tab: ITabItem) => tab.id === 'tab-2')?.active).toBe(false)
    expect(window.sessionStorage.getItem('stacktab-active-tab')).toContain('tab-1')

    panel.destroy()
    runtime.cleanup()
  })

  it('addPage 不原地修改 route.query，且 page.query 保存拷贝', async () => {
    const runtime = await withRuntimeContext()
    const { default: useTabPanel } = await import('@/lib/hooks/useTabPanel')
    const panel = useTabPanel()
    const route = mockRoute('/external')
    const originalQuery = route.query

    panel.addPage(route, {} as never)

    expect(route.query).toBe(originalQuery)
    expect(route.query.__tab).toBeUndefined()

    const createdTab = panel.tabs.value[0]
    const page = createdTab?.pages.peek()
    expect(page?.query).not.toBe(route.query)
    expect(page?.query?.__tab).toEqual(expect.any(String))

    if (page?.query) {
      page.query.extra = 'internal-only'
    }
    expect(route.query.extra).toBeUndefined()

    panel.destroy()
    runtime.cleanup()
  })

  it('addPage 会浅拷贝 route.query 中的数组值', async () => {
    const runtime = await withRuntimeContext()
    const { default: useTabPanel } = await import('@/lib/hooks/useTabPanel')
    const panel = useTabPanel()
    const originalTags = ['a', 'b']
    const route = {
      ...mockRoute('/external'),
      query: {
        tags: originalTags
      }
    }

    panel.addPage(route, {} as never)

    const page = panel.tabs.value[0]?.pages.peek()
    expect(page?.query?.tags).toEqual(['a', 'b'])
    expect(page?.query?.tags).not.toBe(originalTags)

    if (Array.isArray(page?.query?.tags)) {
      page.query.tags.push('internal-only')
    }
    expect(originalTags).toEqual(['a', 'b'])

    panel.destroy()
    runtime.cleanup()
  })

  it('无 __tab 路由刷新后再次 addPage 会复用当前激活 tab 身份', async () => {
    const runtime = await withRuntimeContext()
    const { default: useTabPanel } = await import('@/lib/hooks/useTabPanel')
    const panel = useTabPanel()
    const route = mockRoute('/external')

    panel.addPage(route, {} as never)
    const firstTabId = panel.tabs.value[0]?.id
    const firstPageId = panel.tabs.value[0]?.pages.peek()?.id

    panel.refreshTab(firstTabId!)
    panel.addPage(route, {} as never)

    expect(panel.tabs.value).toHaveLength(1)
    expect(panel.tabs.value[0]?.id).toBe(firstTabId)
    // 活动页刷新不能替换 keep-alive 的缓存身份；外层 refreshKey 负责重建与动画。
    expect(panel.tabs.value[0]?.pages.peek()).toMatchObject({
      id: firstPageId,
      refreshVersion: 1
    })
    expect(panel.refreshKey.value).toBe(0)

    panel.destroy()
    runtime.cleanup()
  })
})
