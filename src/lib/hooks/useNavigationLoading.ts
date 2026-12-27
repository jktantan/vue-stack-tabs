import type { DefineComponent } from 'vue'
import type { RouteLocationNormalized, Router } from 'vue-router'
import type { ITabItem, ITabPage } from '../model/TabModel'
import { decodeTabInfo } from '../utils/tabInfoEncoder'
import { isSameQueryIgnoringReserved, normalizePathname } from '../utils/urlParser'

/** 页面挂载完成后由缓存包装层传回的定位信息。 */
export type PageLoadedPayload = { tabId?: string; pageId?: string }

export interface NavigationLoadingOptions {
  /** 单测或非路由环境可能没有安装 vue-router；此时没有可接管的导航。 */
  router?: Router
  /** 是否启用导航级 loading（对应 StackTabs 的 pageLoading 属性）。 */
  pageLoading: () => boolean
  hasTab: (id: string) => boolean
  getActiveTab: () => ITabItem | null
  getTopPage: (tabId: string) => ITabPage | null
  getComponent: (id: string) => DefineComponent | undefined
  setTabPending: (id: string, pending: boolean) => boolean
}

type PendingNavigation = { tabId: string; token: number }

/**
 * 导航级 loading：把「导航开始 → 导航结束」映射到目标标签的 pending。
 *
 * openTab 的占位只覆盖「新标签」；标签内前进/后退、浏览器前进/后退同样要等
 * 页面 chunk，这里统一用全局路由守卫驱动。首屏导航发生在 <StackTabs> 挂载前，
 * 由宿主的 SPA loading 模板负责。
 */
export default function useNavigationLoading(options: NavigationLoadingOptions) {
  const { router, pageLoading, hasTab, getActiveTab, getTopPage, getComponent, setTabPending } =
    options

  let pendingNavigation: PendingNavigation | null = null
  let pendingNavigationToken = 0

  const clearTabPendingAndTracking = (tabId: string) => {
    if (pendingNavigation?.tabId === tabId) pendingNavigation = null
    setTabPending(tabId, false)
  }

  const invalidatePendingNavigation = () => {
    if (pendingNavigation) clearTabPendingAndTracking(pendingNavigation.tabId)
  }

  /** 页面挂载后按实际挂载的标签与页面撤销 pending，不再猜测当前激活标签。 */
  const handlePageLoaded = (payload?: PageLoadedPayload) => {
    // 不能在导航完成时就撤：此时旧页面还没离场，会先回闪一下再切新页面。
    if (payload?.tabId) {
      const topPage = getTopPage(payload.tabId)
      // 只认目标标签当前栈顶页的挂载事件，忽略其他标签或已被替换的旧页面。
      if (!payload.pageId || topPage?.id === payload.pageId) {
        clearTabPendingAndTracking(payload.tabId)
      }
      return
    }
    // 兼容未携带定位信息的旧版 loaded 事件。
    const activeTab = getActiveTab()
    if (activeTab) clearTabPendingAndTracking(activeTab.id)
  }

  const registerNavigationGuards = (): Array<() => void> => {
    if (!router) return []

    const navigationTokens = new WeakMap<object, PendingNavigation>()

    const resolveTabId = (to: RouteLocationNormalized): string => {
      const encoded = to.query.__tab
      if (typeof encoded === 'string') {
        const info = decodeTabInfo(encoded)
        if (info.id) return info.id
      }
      return getActiveTab()?.id ?? ''
    }

    /** 目标地址是否已经是该标签的已加载页面（页面已就绪，不需要 loading） */
    const isCurrentPage = (
      to: RouteLocationNormalized,
      from: RouteLocationNormalized,
      tabId: string
    ): boolean => {
      // 只是写回/修正 __tab 的 replace：地址没变，不需要 loading
      if (to.path === from.path && isSameQueryIgnoringReserved(to.query, from.query)) {
        return true
      }

      const top = getTopPage(tabId)
      // 乐观页面（forward 已入栈但组件还没加载）不能算已就绪
      if (!top || !getComponent(top.id)) return false

      if (top.path !== normalizePathname(to.path)) return false
      return isSameQueryIgnoringReserved(to.query, top.query ?? {})
    }

    /**
     * 路由组件是否已经加载过（chunk 命中缓存）。
     *
     * 首次访问时 record.components.default 还是 `() => import()`；
     * vue-router 导航完成后会把它替换成已解析的组件对象。
     * 已加载的页面不需要 loading：导航会立即提交，页面挂载也很快。
     */
    const isRouteComponentLoaded = (to: RouteLocationNormalized): boolean => {
      for (const record of to.matched) {
        const component = record.components?.default
        if (!component) continue
        if (typeof component === 'function') return false
        if ((component as { __asyncLoader?: unknown }).__asyncLoader) return false
      }
      return true
    }

    const removeBeforeEach = router.beforeEach((to, from) => {
      // 内网等快速环境可关闭加载态：既不显示遮罩，也不隐藏旧页面
      if (!pageLoading()) return
      if (to.fullPath === from.fullPath) return

      const tabId = resolveTabId(to)
      if (!tabId || !hasTab(tabId)) return

      // 新的导航会取代仍在途的旧导航：先撤掉它遗留的占位。
      invalidatePendingNavigation()

      // 页面已就绪（例如 updatePageState 写回 __tab 的 replace、切回缓存页）：
      // 不设 loading，否则页面不会重新挂载；同时清掉 openTab 占位或旧导航遗留的 pending。
      if (isCurrentPage(to, from, tabId)) {
        setTabPending(tabId, false)
        return
      }

      // 组件已加载过（chunk 命中缓存）：导航会立即完成，不显示 loading。
      // 同时清掉 openTab 占位时设置的 pending。
      if (isRouteComponentLoaded(to)) {
        setTabPending(tabId, false)
        return
      }

      const token = ++pendingNavigationToken
      pendingNavigation = { tabId, token }
      navigationTokens.set(to, pendingNavigation)
      setTabPending(tabId, true)
    })

    // 成功的导航继续等页面挂载事件再撤 loading（避免旧页面回闪）；
    // 取消、重复、重定向等失败导航不会触发 onError，也不能触发 mounted，必须在此清理。
    const removeAfterEach = router.afterEach((to, _from, failure) => {
      const navigation = navigationTokens.get(to)
      if (!navigation) return
      navigationTokens.delete(to)
      if (!failure || pendingNavigation?.token !== navigation.token) return
      clearTabPendingAndTracking(navigation.tabId)
    })

    const removeErrorHandler = router.onError(() => {
      invalidatePendingNavigation()
    })

    return [removeBeforeEach, removeAfterEach, removeErrorHandler]
  }

  return { handlePageLoaded, registerNavigationGuards }
}
