/** @vitest-environment happy-dom */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { decodeTabInfo } from '@/lib/utils/tabInfoEncoder'

const push = vi.fn()
const active = vi.fn()
const hasTab = vi.fn()
const canAddTab = vi.fn()
const getTab = vi.fn()
const renewTab = vi.fn()
const refreshKey = { value: 0 }
const tabs = { value: [] }
const pages = { list: vi.fn(), clear: vi.fn(), push: vi.fn(), peek: vi.fn() }
const rollbackRenew = vi.fn()
const addTab = vi.fn()
const getActiveTab = vi.fn()
const setTabPending = vi.fn()
const removeTabForce = vi.fn()
const runtimeContext = {
  iframePath: { value: '/iframe' }
}

vi.mock('vue-router', () => {
  const NavigationFailureType = {
    aborted: 'aborted',
    cancelled: 'cancelled',
    duplicated: 'duplicated'
  }
  return {
    NavigationFailureType,
    useRouter: () => ({ push, replace: vi.fn() }),
    isNavigationFailure: (value: unknown, type?: unknown) =>
      typeof value === 'object' &&
      value !== null &&
      'type' in value &&
      (type === undefined || (value as { type?: unknown }).type === type)
  }
})

vi.mock('@/lib/hooks/useTabPanel', () => ({
  default: () => ({
    active,
    hasTab,
    refreshKey,
    reset: vi.fn(),
    canAddTab,
    renewTab,
    getTab,
    getActiveTab,
    getTopPage: () => pages.peek(),
    tabs,
    addTab,
    removeTab: vi.fn(),
    removeTabForce,
    removeAllTabs: vi.fn(),
    refreshTab: vi.fn(),
    refreshAllTabs: vi.fn(),
    setTabPending
  })
}))

vi.mock('@/lib/hooks/stackTabsContext', () => ({
  resolveStackTabsRuntimeContext: () => runtimeContext
}))

describe('useTabActions', () => {
  beforeEach(() => {
    vi.resetModules()
    push.mockReset()
    active.mockReset()
    hasTab.mockReset()
    canAddTab.mockReset()
    getTab.mockReset()
    renewTab.mockReset()
    pages.list.mockReset()
    pages.clear.mockReset()
    pages.push.mockReset()
    pages.peek.mockReset()
    rollbackRenew.mockReset()
    addTab.mockReset()
    getActiveTab.mockReset()
    setTabPending.mockReset()
    removeTabForce.mockReset()
    runtimeContext.iframePath.value = '/iframe'
    refreshKey.value = 0
    push.mockResolvedValue(undefined)
    canAddTab.mockReturnValue(true)
    hasTab.mockReturnValue(false)
    getActiveTab.mockReturnValue(undefined)
  })

  it('打开已存在标签时等待激活导航，NavigationFailure 应 reject', async () => {
    const failure = { type: 'aborted' }
    hasTab.mockReturnValue(true)
    active.mockRejectedValue(failure)

    const { default: useTabActions } = await import('@/lib/hooks/useTabActions')
    const { openTab } = useTabActions()

    await expect(openTab({ id: 'tab-1', title: '已存在', path: '/exists' })).rejects.toBe(failure)
    expect(active).toHaveBeenCalledWith('tab-1')
  })

  it('openTab 忽略 path query 与 tab.query 中的保留 __tab，始终使用内部编码', async () => {
    const { default: useTabActions } = await import('@/lib/hooks/useTabActions')
    const { openTab } = useTabActions()

    await expect(
      openTab({
        id: 'safe-tab',
        title: 'Safe',
        path: '/orders?__tab=attacker&foo=1',
        query: {
          __tab: 'attacker-2',
          bar: '2'
        }
      })
    ).resolves.toBe('safe-tab')

    expect(push).toHaveBeenCalledTimes(1)
    const route = push.mock.calls[0]?.[0]
    expect(route).toMatchObject({ path: '/orders' })
    expect(route.query.foo).toBe('1')
    expect(route.query.bar).toBe('2')
    expect(route.query.__tab).not.toBe('attacker')
    expect(route.query.__tab).not.toBe('attacker-2')
    expect(decodeTabInfo(String(route.query.__tab))).toMatchObject({
      id: 'safe-tab',
      title: 'Safe'
    })
  })

  it('openTab 遇到非法 tab URL 时 reject 且不调用 router.push', async () => {
    const { default: useTabActions } = await import('@/lib/hooks/useTabActions')
    const { openTab } = useTabActions()

    await expect(
      openTab({ id: 'bad-tab', title: 'Bad', path: 'javascript:void(0)' })
    ).rejects.toThrow('Invalid tab URL')

    expect(push).not.toHaveBeenCalled()
  })

  it('打开新标签时 router.push resolve NavigationFailure 应 reject', async () => {
    const failure = { type: 'aborted' }
    push.mockResolvedValue(failure)

    const { default: useTabActions } = await import('@/lib/hooks/useTabActions')
    const { openTab } = useTabActions()

    await expect(openTab({ id: 'new-tab', title: '新标签', path: '/new' })).rejects.toBe(failure)
  })

  it('renew 当前标签时 duplicated 导航视为成功', async () => {
    const duplicated = { type: 'duplicated' }
    push.mockResolvedValue(duplicated)
    hasTab.mockReturnValue(true)
    getTab.mockReturnValue({ id: 'tab-1', active: true, pages })
    renewTab.mockReturnValue(vi.fn())

    const { default: useTabActions } = await import('@/lib/hooks/useTabActions')
    const { openTab } = useTabActions()

    await expect(openTab({ id: 'tab-1', title: '续签', path: '/same' }, true)).resolves.toBe(
      'tab-1'
    )
    expect(push).toHaveBeenCalledTimes(1)
  })

  it('非 renew 的新标签遇到 duplicated 导航仍然 reject', async () => {
    const duplicated = { type: 'duplicated' }
    push.mockResolvedValue(duplicated)

    const { default: useTabActions } = await import('@/lib/hooks/useTabActions')
    const { openTab } = useTabActions()

    await expect(openTab({ id: 'new-tab', title: '新标签', path: '/same' })).rejects.toBe(
      duplicated
    )
  })

  it('renew 已存在标签时不受最大数量限制', async () => {
    hasTab.mockReturnValue(true)
    canAddTab.mockReturnValue(false)
    getTab.mockReturnValue({ id: 'tab-1', active: false })

    const { default: useTabActions } = await import('@/lib/hooks/useTabActions')
    const { openTab } = useTabActions()

    await expect(openTab({ id: 'tab-1', title: '续签', path: '/renew' }, true)).resolves.toBe(
      'tab-1'
    )

    expect(renewTab).toHaveBeenCalledWith({ id: 'tab-1', title: '续签', path: '/renew' })
    expect(push).toHaveBeenCalledTimes(1)
  })

  it('renew 已存在且激活标签导航失败时回滚 refreshKey', async () => {
    const failure = { type: 'aborted' }
    const currentTab = { id: 'tab-1', active: true, pages }
    hasTab.mockReturnValue(true)
    getTab.mockReturnValue(currentTab)
    renewTab.mockReturnValue(rollbackRenew)
    refreshKey.value = 7
    push.mockResolvedValue(failure)

    const { default: useTabActions } = await import('@/lib/hooks/useTabActions')
    const { openTab } = useTabActions()

    await expect(openTab({ id: 'tab-1', title: '续签', path: '/renew' }, true)).rejects.toBe(
      failure
    )

    expect(rollbackRenew).toHaveBeenCalledTimes(1)
    expect(refreshKey.value).toBe(7)
  })

  it('setIFramePath 写入 runtime context，iframe tab 使用 context 中的占位路由', async () => {
    const { default: useTabActions } = await import('@/lib/hooks/useTabActions')
    const { openTab, setIFramePath } = useTabActions()

    setIFramePath('/frame-host')

    expect(runtimeContext.iframePath.value).toBe('/frame-host')

    await expect(
      openTab({ id: 'iframe-tab', title: 'Iframe', path: 'https://example.com/page', iframe: true })
    ).resolves.toBe('iframe-tab')

    expect(push).toHaveBeenCalledTimes(1)
    const route = push.mock.calls[0]?.[0]
    expect(route.path).toBe('/frame-host')
    expect(route.query.__src).toBe(encodeURIComponent('https://example.com/page'))
  })

  it('openTab 不原地修改传入的 tab.query', async () => {
    const originalQuery = {
      bar: '2'
    }
    const { default: useTabActions } = await import('@/lib/hooks/useTabActions')
    const { openTab } = useTabActions()

    await expect(
      openTab({
        id: 'immutable-tab',
        title: 'Immutable',
        path: '/immutable?foo=1',
        query: originalQuery
      })
    ).resolves.toBe('immutable-tab')

    expect(originalQuery).toEqual({ bar: '2' })
    const route = push.mock.calls[0]?.[0]
    expect(route.query).not.toBe(originalQuery)
    expect(route.query.foo).toBe('1')
    expect(route.query.bar).toBe('2')
    expect(route.query.__tab).toEqual(expect.any(String))
  })

  it('openTab 在导航完成前先创建 pending 占位标签', async () => {
    hasTab.mockReturnValueOnce(false).mockReturnValue(true)
    getActiveTab.mockReturnValue({ id: 'home' })

    const { default: useTabActions } = await import('@/lib/hooks/useTabActions')
    const { openTab } = useTabActions()

    await expect(openTab({ id: 'new-tab', title: '新标签', path: '/new' })).resolves.toBe('new-tab')

    expect(addTab).toHaveBeenCalledTimes(1)
    const placeholder = addTab.mock.calls[0]?.[0]
    expect(placeholder).toMatchObject({
      id: 'new-tab',
      title: '新标签',
      active: true,
      pending: true
    })
    expect(placeholder.pages.list()).toEqual([])
    // 普通标签只在这里置为 pending；loading 由 StackTabs 在页面挂载后清除
    expect(setTabPending).toHaveBeenCalledTimes(1)
    expect(setTabPending).toHaveBeenCalledWith('new-tab', true)
    expect(removeTabForce).not.toHaveBeenCalled()
  })

  it('openTab 导航失败时移除占位并恢复之前的激活标签', async () => {
    const failure = { type: 'aborted' }
    hasTab.mockReturnValueOnce(false).mockReturnValue(true)
    getActiveTab.mockReturnValueOnce({ id: 'home' }).mockReturnValue({ id: 'new-tab' })
    push.mockResolvedValue(failure)

    const { default: useTabActions } = await import('@/lib/hooks/useTabActions')
    const { openTab } = useTabActions()

    await expect(openTab({ id: 'new-tab', title: '新标签', path: '/new' })).rejects.toBe(failure)

    expect(removeTabForce).toHaveBeenCalledWith('new-tab')
    expect(active).toHaveBeenCalledWith('home', false)
  })

  it('新标签导航同步抛出异常时也会移除占位并恢复之前的激活标签', async () => {
    hasTab.mockReturnValueOnce(false).mockReturnValue(true)
    getActiveTab.mockReturnValueOnce({ id: 'home' }).mockReturnValue({ id: 'bad-tab' })

    const { default: useTabActions } = await import('@/lib/hooks/useTabActions')
    const { openTab } = useTabActions()

    await expect(
      openTab({
        id: 'bad-tab',
        title: '非法 iframe 路径',
        iframe: true,
        iframeRefreshMode: 'reload',
        path: '\uD800'
      })
    ).rejects.toBeInstanceOf(URIError)

    expect(addTab).toHaveBeenCalledTimes(1)
    expect(removeTabForce).toHaveBeenCalledWith('bad-tab')
    expect(active).toHaveBeenCalledWith('home', false)
  })

  it('renew 导航同步抛出异常时也会回滚续签状态与 refreshKey', async () => {
    hasTab.mockReturnValue(true)
    getTab.mockReturnValue({ id: 'tab-1', active: true, pages })
    renewTab.mockReturnValue(rollbackRenew)
    refreshKey.value = 7

    const { default: useTabActions } = await import('@/lib/hooks/useTabActions')
    const { openTab } = useTabActions()

    await expect(
      openTab({ id: 'tab-1', title: '续签', path: 123 as unknown as string }, true)
    ).rejects.toBeInstanceOf(TypeError)

    expect(renewTab).toHaveBeenCalledTimes(1)
    expect(rollbackRenew).toHaveBeenCalledTimes(1)
    expect(refreshKey.value).toBe(7)
    expect(push).not.toHaveBeenCalled()
  })

  it('getWrapper 可按 tabId 或 pageId 精确获取缓存容器，未传参数保持兼容行为', async () => {
    document.body.innerHTML = [
      '<div id="W-page-1" class="stack-tab__cache-page-wrapper"></div>',
      '<div id="W-page-2" class="stack-tab__cache-page-wrapper"></div>'
    ].join('')
    pages.peek.mockReturnValue({ id: 'page-2' })
    getTab.mockReturnValue({ pages })

    const { default: useTabActions } = await import('@/lib/hooks/useTabActions')
    const { getWrapper } = useTabActions()

    expect(getWrapper()).toBe(document.getElementById('W-page-1'))
    expect(getWrapper({ tabId: 'tab-2' })).toBe(document.getElementById('W-page-2'))
    expect(getWrapper({ pageId: 'page-1' })).toBe(document.getElementById('W-page-1'))
    expect(getWrapper({ pageId: 'missing' })).toBeUndefined()
  })

  it('同一运行时上下文复用同一组操作 API', async () => {
    const { default: useTabActions } = await import('@/lib/hooks/useTabActions')
    const first = useTabActions(runtimeContext as never)
    const second = useTabActions(runtimeContext as never)

    expect(second).toBe(first)
  })
})
