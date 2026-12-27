<!--
  StackTabs - 堆叠式标签页主组件

  职责：
  - 标签页容器，集成 TabHeader、router-view、keep-alive、iframe 展示
  - 包裹在 router-view 外层，将路由渲染到对应标签的缓存页面中

  数据流：
  - useTabPanel：tabs、缓存列表与页面级刷新版本
  - useTabActions：openTab/closeTab 等，需 setIFramePath
  - keep-alive include=caches，exclude=excludedCacheIdsForRefresh（刷新时排除）
-->
<script lang="ts" setup>
import {
  computed,
  getCurrentInstance,
  inject,
  onBeforeMount,
  onBeforeUnmount,
  provide,
  ref,
  toRef,
  watch
} from 'vue'
import type { TransitionProps } from 'vue'
import { getMaxZIndex, invalidateZIndexCache } from './utils/scrollUtils'
import { isAllowedTabUrl } from './utils/urlParser'
import { applyStackTabsLocale } from './i18n/stackTabsLocale'
import { type ITabData, TabScrollMode } from './model/TabModel'
import type { StackTabsPageScroll } from './model/PageScroll'
import type { StackTabsPageResolver } from './model/PageResolver'
import type { TabScrollShadowConfig } from './hooks/tabScrollShadowContext'
import TabHeader from './components/TabHeader/index.vue'
import StackKeepAlive from './components/StackKeepAlive/StackKeepAlive.vue'
import PageLoading from './components/PageLoading.vue'
import useTabPanel from './hooks/useTabPanel'
import useTabActions from './hooks/useTabActions'
import { useI18n } from 'vue-i18n-lite'
import { useRouter } from 'vue-router'
import type { RouteLocationNormalized, Router } from 'vue-router'
import { decodeTabInfo } from './utils/tabInfoEncoder'
import { isSameQueryIgnoringReserved } from './utils/urlParser'
import { TabEventType, tabEmitterKey } from './hooks/useTabEventBus'
import {
  createStackTabsRuntimeContext,
  maximumKey,
  registerStackTabsRuntimeContext,
  stackTabsContextKey,
  unregisterStackTabsRuntimeContext
} from './hooks/stackTabsContext'
import { getStackTabPanelId, getStackTabTabId } from './utils/stackTabsA11y'
import { useIframeManager } from './hooks/useIframeManager'
type StackTabsIframeReferrerPolicy =
  | ''
  | 'no-referrer'
  | 'no-referrer-when-downgrade'
  | 'origin'
  | 'origin-when-cross-origin'
  | 'same-origin'
  | 'strict-origin'
  | 'strict-origin-when-cross-origin'
  | 'unsafe-url'

const emit = defineEmits(['onActive', 'onPageLoaded'])
const props = withDefaults(
  defineProps<{
    /** 初始标签列表，仅在组件挂载时使用 / Initial tab list, applied when the component mounts */
    defaultTabs?: ITabData[]
    /**
     * 固定首页：始终位于第一位、不可关闭、不可移动，其他标签也不能排到它前面。
     * Fixed home tab: always first, cannot be closed or moved, and other tabs cannot precede it.
     */
    homeTab?: ITabData
    /** 标签页最大数量，默认 20 / Maximum number of tabs (default: 20) */
    max?: number
    /**
     * 导航期间是否显示页面加载态，默认 true。
     *
     * 内网等页面 chunk 加载很快的场景可以关闭：关闭后不显示 loading 遮罩，
     * 也不会隐藏旧页面，页面在导航完成后直接切换。
     *
     * Whether to show the page loading state during navigation (default: true).
     * Disable it when page chunks load fast (e.g. intranet): no loading mask and
     * the old page stays visible until navigation completes.
     */
    pageLoading?: boolean
    /**
     * 页面解析器：按当前路由决定页签内实际渲染的页面组件。
     * 返回空时渲染路由匹配到的页面；返回组件或 VNode 时只替换渲染内容，
     * 路由、URL、页签与页面栈都不变，适合权限拒绝（403）、维护页等场景。
     *
     * Page resolver: decides what the tab content renders for the current route.
     * Return nothing to render the matched route component; return a component or VNode
     * to override only the rendered content. Route, URL, tab and page stack stay intact,
     * which fits permission denials (403), maintenance pages, etc.
     */
    pageResolver?: StackTabsPageResolver
    /**
     * 是否启用右键菜单，或传入自定义菜单项数组，默认 true。
     * Enables the context menu, or pass a custom menu item array (default: true).
     */
    contextmenu?: boolean | object
    /**
     * 前进时的页面切换过渡动画名称，默认 `stack-tab-swap`。
     * Page transition name when navigating forward (default: `stack-tab-swap`).
     */
    pageTransition?: string
    /**
     * 后退时的页面切换过渡动画名称，默认 `stack-tab-swap-back`。
     * Page transition name when navigating back (default: `stack-tab-swap-back`).
     */
    pageTransitionBack?: string
    /**
     * 标签切换过渡动画：可传动画名称，或完整的 TransitionProps，默认 `stack-tab-zoom`。
     * Tab transition: an animation name or full TransitionProps (default: `stack-tab-zoom`).
     */
    tabTransition?: string | TransitionProps
    /**
     * 标签栏的滚动模式（滚轮 / 按钮 / 两者都支持），默认 `TabScrollMode.BOTH`。
     * Tab bar scroll mode (wheel / buttons / both), defaults to `TabScrollMode.BOTH`.
     */
    tabScrollMode?: TabScrollMode
    /** 组件容器宽度，默认 `100%` / Container width (default: `100%`) */
    width?: string
    /** 组件容器高度，默认 `100%` / Container height (default: `100%`) */
    height?: string
    /**
     * 组件容器背景，可传任意 CSS background 值（颜色、渐变、图片等），默认白色。
     * 优先级高于 `--stack-tab-background` 变量；不传时由 CSS 变量控制。
     *
     * Container background. Accepts any CSS background value (color, gradient, image...).
     * Defaults to white. Takes precedence over the `--stack-tab-background` variable.
     */
    background?: string
    /**
     * 界面语言，如 `zh-CN`、`en`；不传时跟随库的默认语言。
     * UI locale, e.g. `zh-CN` or `en`; falls back to the library default when omitted.
     */
    i18n?: string
    /**
     * 标签栏滚动一次移动的距离（px），默认 300。
     * Distance (px) the tab bar scrolls per step (default: 300).
     */
    space?: number
    /**
     * 内容区滚动策略：
     * - `'native'`：由库内 wrapper 使用原生滚动；
     * - `'none'`：库不接管滚动，由页面自己处理；
     * - `Component`：由传入的滚动组件接管。
     *
     * 默认 `'none'`。
     *
     * Content scroll strategy:
     * - `'native'`: the internal wrapper uses native scrolling;
     * - `'none'`: the library does not handle scrolling; the page does;
     * - `Component`: a custom scroll component takes over.
     *
     * Defaults to `'none'`.
     */
    pageScroll?: StackTabsPageScroll
    /**
     * 内容区上下阴影开关（默认 true）。
     * 传 `false` 同时关闭两侧；传对象可单独关闭某一侧，例如 `{ top: false }`。
     * 页面内组件还可以通过 `useTabScrollShadow().setEnabled()` 单独覆盖。
     * 对象需整体替换才会生效（直接修改对象属性不会触发更新）。
     *
     * Top/bottom shadow for the content area (default: true).
     * Pass `false` to disable both sides, or an object to disable one side, e.g. `{ top: false }`.
     * Components inside the page can override it via `useTabScrollShadow().setEnabled()`.
     * The object must be replaced as a whole (mutating a property does not trigger updates).
     */
    scrollShadow?: TabScrollShadowConfig
    /**
     * iframe 占位页路由路径，用作 iframe 标签的渲染入口（必填）。
     * Route path of the iframe placeholder page, used as the render entry for iframe tabs (required).
     */
    iframePath: string
    /**
     * 会话存储 key 前缀，用于区分不同应用实例，默认空字符串。
     * Prefix for session-storage keys to distinguish app instances (default: empty string).
     */
    sessionPrefix?: string
    /**
     * 允许与 iframe 通过 postMessage 通信的源列表，默认不允许任何源（空数组）。
     * Origins allowed to communicate with the iframe via postMessage (default: none).
     */
    iframeAllowedOrigins?: string[]
    /**
     * iframe 的 sandbox 属性，默认 `allow-scripts allow-forms allow-popups allow-downloads allow-same-origin`。
     * The iframe `sandbox` attribute (default: `allow-scripts allow-forms allow-popups allow-downloads allow-same-origin`).
     */
    iframeSandbox?: string
    /**
     * iframe 的 referrerpolicy 属性，默认 `strict-origin-when-cross-origin`。
     * The iframe `referrerpolicy` attribute (default: `strict-origin-when-cross-origin`).
     */
    iframeReferrerPolicy?: StackTabsIframeReferrerPolicy
    /** iframe 的 allow 属性（权限策略），默认空字符串 / The iframe `allow` attribute (default: empty) */
    iframeAllow?: string
    /**
     * iframe 加载超时时间（毫秒），超时后提示加载失败，默认 15000。
     * Iframe load timeout in milliseconds; a failure notice is shown after it (default: 15000).
     */
    iframeLoadTimeout?: number
  }>(),
  {
    defaultTabs: () => [],
    homeTab: undefined,
    max: 20,
    pageLoading: true,
    pageResolver: undefined,
    contextmenu: true,
    tabTransition: 'stack-tab-zoom',
    pageTransition: 'stack-tab-swap',
    pageTransitionBack: 'stack-tab-swap-back',
    tabScrollMode: TabScrollMode.BOTH,
    width: '100%',
    height: '100%',
    background: '',
    i18n: undefined,
    space: 300,
    pageScroll: 'none',
    scrollShadow: true,
    sessionPrefix: '',
    iframeAllowedOrigins: () => [],
    iframeSandbox: 'allow-scripts allow-forms allow-popups allow-downloads allow-same-origin',
    iframeReferrerPolicy: 'strict-origin-when-cross-origin' as StackTabsIframeReferrerPolicy,
    iframeAllow: '',
    iframeLoadTimeout: 15000
  }
)

// iframePath 必填：用于 iframe 占位页（StackTabs 把 iframe 标签路由到这个 path 渲染）。
// 这里在开发期给出明确错误，避免空字符串导致 router.push({ path: '' }) 跳到首页的隐式行为。
if (typeof props.iframePath !== 'string' || props.iframePath.trim() === '') {
  const message = '[vue-stack-tabs] <VueStackTabs> requires the "iframePath" prop (e.g. "/iframe").'
  if (!import.meta.env.PROD) {
    throw new Error(message)
  }
  console.error(message)
}

const { changeLocale, t } = useI18n()
const runtimeContext =
  inject(stackTabsContextKey, null) ??
  createStackTabsRuntimeContext({
    iframePath: props.iframePath,
    maxTabCount: props.max,
    pageScroll: props.pageScroll,
    scrollShadow: props.scrollShadow,
    sessionPrefix: props.sessionPrefix
  })
const stackTabsApp = getCurrentInstance()?.appContext.app
const isRuntimeContextOwner = registerStackTabsRuntimeContext(
  runtimeContext,
  stackTabsApp ? { app: stackTabsApp } : undefined
)
if (isRuntimeContextOwner) {
  provide(stackTabsContextKey, runtimeContext)
  provide(tabEmitterKey, runtimeContext.eventBus)
}
const maximum = ref<boolean>(false)
const maximumZIndex = ref<number>()
if (isRuntimeContextOwner) {
  provide(maximumKey, maximum)
}
watch(maximum, (isMaximum) => {
  // 最大化切换会显著改变 body 下元素层叠顺序，先失效缓存再读取避免过期结果。
  invalidateZIndexCache()
  maximumZIndex.value = isMaximum ? getMaxZIndex('body *:not(.stack-tab,.stack-tab *)') : undefined
})
const panelApi = isRuntimeContextOwner
  ? useTabPanel(runtimeContext)
  : {
      tabs: runtimeContext.tabs,
      iframeRefreshKeys: runtimeContext.iframeRefreshKeys,
      destroy: () => undefined,
      initialize: () => undefined,
      setMaxSize: () => undefined,
      setPageScroll: () => undefined,
      setSessionPrefix: () => undefined,
      hasTab: () => false,
      getActiveTab: () => null,
      getTopPage: () => null,
      getComponent: () => undefined,
      setTabPending: () => false
    }
const {
  tabs,
  iframeRefreshKeys,
  destroy,
  initialize,
  setMaxSize,
  setPageScroll,
  setSessionPrefix,
  hasTab,
  getActiveTab,
  getTopPage,
  getComponent,
  setTabPending
} = panelApi
const router = useRouter() as Router | undefined
const tabActions = isRuntimeContextOwner
  ? useTabActions(runtimeContext)
  : {
      setIFramePath: () => undefined,
      openTab: () => Promise.resolve(undefined),
      openInNewWindow: () => undefined
    }
const { setIFramePath, openTab, openInNewWindow } = tabActions
if (isRuntimeContextOwner) {
  setIFramePath(props.iframePath)
  setPageScroll(props.pageScroll)
  runtimeContext.scrollShadow.value = props.scrollShadow
  setMaxSize(props.max)
  applyStackTabsLocale(changeLocale, props.i18n)

  // 这些 props 在 setup 时写入运行时上下文；后续变化需要同步，
  // 否则调用方动态调整 max / 滚动模式 / session 前缀不会生效。
  watch(
    () => props.max,
    (value) => setMaxSize(value)
  )
  watch(
    () => props.pageScroll,
    (value) => setPageScroll(value)
  )
  watch(
    () => props.scrollShadow,
    (value) => {
      runtimeContext.scrollShadow.value = value
    }
  )
  watch(
    () => props.sessionPrefix,
    (value) => setSessionPrefix(value)
  )
  watch(
    () => props.i18n,
    (value) => applyStackTabsLocale(changeLocale, value)
  )
}

const onTabActive = (id: string) => {
  emit('onActive', id)
}
type PageLoadedPayload = { tabId?: string; pageId?: string }
type PendingNavigation = { tabId: string; token: number }
let pendingNavigation: PendingNavigation | null = null
let pendingNavigationToken = 0

const clearTabPendingAndTracking = (tabId: string) => {
  if (pendingNavigation?.tabId === tabId) pendingNavigation = null
  setTabPending(tabId, false)
}

const invalidatePendingNavigation = () => {
  if (pendingNavigation) clearTabPendingAndTracking(pendingNavigation.tabId)
}

const onComponentLoaded = (payload?: PageLoadedPayload) => {
  // 目标页面已挂载：撤掉导航 loading（普通标签的 pending 在这里结束）。
  // 不能在导航完成时就撤：此时旧页面还没离场，会先回闪一下再切新页面。
  if (payload?.tabId) {
    const topPage = getTopPage(payload.tabId)
    // 只认目标标签当前栈顶页的挂载事件，忽略其他标签或已被替换的旧页面。
    if (!payload.pageId || topPage?.id === payload.pageId) {
      clearTabPendingAndTracking(payload.tabId)
    }
  } else {
    const activeTab = getActiveTab()
    if (activeTab) clearTabPendingAndTracking(activeTab.id)
  }
  emit('onPageLoaded')
}

const pageSwitch = ref<string>(props.pageTransition)
const emitter = runtimeContext.eventBus
// 动态修改过渡名时同步当前状态；事件驱动的 forward/backward 切换不会被覆盖。
watch(
  () => props.pageTransition,
  (value, previous) => {
    if (pageSwitch.value === previous) pageSwitch.value = value
  }
)
watch(
  () => props.pageTransitionBack,
  (value, previous) => {
    if (pageSwitch.value === previous) pageSwitch.value = value
  }
)
const forwardHandler = () => {
  pageSwitch.value = props.pageTransition
}
const backwardHandler = () => {
  pageSwitch.value = props.pageTransitionBack
}
if (isRuntimeContextOwner) {
  emitter.on(TabEventType.FORWARD, forwardHandler)
  emitter.on(TabEventType.BACKWARD, backwardHandler)
}

const {
  iframeTabs,
  activeNonIframeTab,
  hasActiveNonIframeTab,
  iframeSrcMap,
  getIframeRefreshKey,
  getIframeKey,
  getIframeLoadState,
  shouldShowIframeLoading,
  shouldShowIframeError,
  retryIframe,
  setIframeRef,
  handleIframeLoad,
  handleRefreshIframePostMessage,
  createMessageHandler
} = useIframeManager({
  tabs,
  iframeRefreshKeys,
  // 传 ref 而不是快照，props 动态变化时超时时间立即生效。
  iframeLoadTimeout: toRef(props, 'iframeLoadTimeout'),
  t
})

const allowedOrigins = computed(() => {
  const origin = typeof window !== 'undefined' ? window.location.origin : ''
  const extra = props.iframeAllowedOrigins ?? []
  return [origin, ...extra].filter(Boolean)
})
const handleMessage = createMessageHandler(allowedOrigins, openTab)

if (isRuntimeContextOwner) {
  emitter.on(TabEventType.REFRESH_IFRAME_POSTMESSAGE, handleRefreshIframePostMessage)
}

/**
 * 导航级 loading：把「导航开始 → 导航结束」映射到目标标签的 pending。
 *
 * openTab 的占位只覆盖「新标签」；标签内前进/后退、浏览器前进/后退同样要等
 * 页面 chunk，这里统一用全局路由守卫驱动。首屏导航发生在 <StackTabs> 挂载前，
 * 由宿主的 SPA loading 模板负责。
 */
let removeNavigationGuards: Array<() => void> = []

const registerNavigationGuards = (): Array<() => void> => {
  // 单测或非路由环境可能没有安装 vue-router；此时没有可接管的导航。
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

    const path = to.path.endsWith('/') ? to.path.slice(0, -1) : to.path
    if (top.path !== path) return false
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
    if (!props.pageLoading) return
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

onBeforeMount(() => {
  if (!isRuntimeContextOwner) return
  setSessionPrefix(props.sessionPrefix)
  initialize(props.defaultTabs, props.homeTab)
  window.addEventListener('message', handleMessage)
  // SSR 没有导航；客户端挂载后再接管导航 loading
  if (typeof window !== 'undefined') {
    removeNavigationGuards = registerNavigationGuards()
  }
})
onBeforeUnmount(() => {
  if (!isRuntimeContextOwner) return
  for (const remove of removeNavigationGuards) remove()
  removeNavigationGuards = []
  window.removeEventListener('message', handleMessage)
  emitter.off(TabEventType.REFRESH_IFRAME_POSTMESSAGE, handleRefreshIframePostMessage)
  emitter.off(TabEventType.FORWARD, forwardHandler)
  emitter.off(TabEventType.BACKWARD, backwardHandler)
  destroy()
  unregisterStackTabsRuntimeContext(
    runtimeContext,
    stackTabsApp ? { app: stackTabsApp } : undefined
  )
})
</script>
<template>
  <div
    v-if="isRuntimeContextOwner"
    class="stack-tab"
    :style="{
      width: width,
      height: height,
      background: background || undefined,
      'z-index': maximumZIndex
    }"
    :class="{ 'stack-tab--maximum': maximum }"
  >
    <!-- 背景插槽：可传入背景组件（WebGL / Canvas / 图片 / 渐变等由组件自行绘制），铺在容器背景之上、页签头与内容之下 -->
    <div v-if="$slots.background" class="stack-tab__background" aria-hidden="true">
      <slot name="background" />
    </div>
    <tab-header
      :space="space"
      :tab-transition="tabTransition"
      :tab-scroll-mode="tabScrollMode"
      :contextmenu="contextmenu"
      :max="max"
      @active="onTabActive"
    >
      <template #leftButton>
        <slot name="leftButton" />
      </template>
      <template #rightButton>
        <slot name="rightButton" />
      </template>
    </tab-header>
    <div class="stack-tab__container">
      <Transition :name="pageSwitch" appear>
        <div
          v-show="hasActiveNonIframeTab"
          :id="activeNonIframeTab ? getStackTabPanelId(activeNonIframeTab.id) : undefined"
          :key="'keep-alive'"
          class="stack-tab__keep-alive-panel"
          :role="activeNonIframeTab ? 'tabpanel' : undefined"
          :aria-labelledby="
            activeNonIframeTab ? getStackTabTabId(activeNonIframeTab.id) : undefined
          "
          :aria-hidden="activeNonIframeTab ? undefined : 'true'"
          :hidden="!hasActiveNonIframeTab"
        >
          <div
            class="stack-tab__page-host"
            :class="{ 'is-pending': pageLoading && activeNonIframeTab?.pending }"
          >
            <StackKeepAlive
              :transition-name="pageSwitch"
              :page-resolver="pageResolver"
              @loaded="onComponentLoaded"
            />
          </div>
          <!-- 占位标签：页签已出现、目标页面仍在导航/加载中 -->
          <Transition name="stack-tab-page-loading">
            <div v-if="pageLoading && activeNonIframeTab?.pending" class="stack-tab__page-pending">
              <slot name="pageLoading" :tab="activeNonIframeTab">
                <PageLoading :tab-id="activeNonIframeTab.id" :visible="true" />
              </slot>
            </div>
          </Transition>
        </div>
      </Transition>
      <div class="stack-tab__iframes">
        <Transition
          v-for="frame of iframeTabs"
          :key="getIframeKey(frame)"
          :name="pageSwitch"
          appear
        >
          <div
            v-show="frame.active"
            :id="getStackTabPanelId(frame.id)"
            :key="getIframeKey(frame)"
            class="stack-tab__iframe-wrapper"
            role="tabpanel"
            :aria-labelledby="getStackTabTabId(frame.id)"
          >
            <div
              v-if="shouldShowIframeLoading(frame.id)"
              class="stack-tab__iframe-loading"
              role="status"
              aria-live="polite"
              :aria-label="t('VueStackTab.loading')"
            >
              <slot name="iframeLoading" :tab="frame">
                <span class="stack-tab__iframe-loading-text">{{ t('VueStackTab.loading') }}</span>
              </slot>
            </div>
            <div
              v-if="shouldShowIframeError(frame.id)"
              class="stack-tab__iframe-error"
              role="alert"
            >
              <slot name="iframeError" :tab="frame" :retry="retryIframe">
                <span class="stack-tab__iframe-error-text">
                  {{ getIframeLoadState(frame.id).message ?? t('VueStackTab.iframeLoadTimeout') }}
                </span>
                <button
                  type="button"
                  class="stack-tab__iframe-error-retry"
                  @click="retryIframe(frame.id)"
                >
                  {{ t('VueStackTab.retry') }}
                </button>
                <button
                  v-if="frame.url && isAllowedTabUrl(frame.url)"
                  type="button"
                  class="stack-tab__iframe-error-open"
                  @click="openInNewWindow(frame.id)"
                >
                  {{ t('VueStackTab.openInNewWindow') }}
                </button>
              </slot>
            </div>
            <iframe
              :ref="(el) => setIframeRef(frame.id, el as HTMLIFrameElement | null)"
              class="stack-tab__iframe"
              :src="iframeSrcMap[frame.id] || 'about:blank'"
              :data-refresh-key="getIframeRefreshKey(frame.id)"
              :title="frame.title || t('VueStackTab.iframeTitle') || 'Stack tab iframe'"
              :sandbox="iframeSandbox || undefined"
              :referrerpolicy="iframeReferrerPolicy"
              :allow="iframeAllow || undefined"
              frameborder="0"
              @load="handleIframeLoad(frame, $event)"
            />
          </div>
        </Transition>
      </div>
    </div>
  </div>
</template>
