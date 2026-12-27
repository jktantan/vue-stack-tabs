/**
 * tabPanel/state - 标签页运行时状态 factory
 *
 * 职责：创建 tabs、caches、components、驱逐集合、滚动位置等运行时状态。
 * 注意：本文件不导出模块级可变状态；每个 Vue app 只有一个 StackTabsRuntimeContext 持有这些状态。
 */
import type { DefineComponent, Ref, ShallowRef } from 'vue'
import { ref, shallowRef } from 'vue'
import type { ITabItem } from '../../model/TabModel'
import type { StackTabsPageScroll } from '../../model/PageScroll'
import type { TabScrollShadowConfig } from '../tabScrollShadowContext'

export interface TabPanelRuntimeStateOptions {
  maxTabCount?: number
  pageScroll?: StackTabsPageScroll
  scrollShadow?: TabScrollShadowConfig
  sessionPrefix?: string
}

export interface ScrollPosition {
  top: number
  left: number
}

export interface TabPanelRuntimeState {
  tabs: Ref<ITabItem[]>
  caches: ShallowRef<string[]>
  components: Map<string, DefineComponent>
  cacheIdsToEvict: Set<string>
  tabIdsToEvict: Set<string>
  refreshKey: Ref<number>
  scrollPositionsByPageId: Map<string, Map<string, ScrollPosition>>
  isInitialized: Ref<boolean>
  iframeRefreshKeys: Ref<Record<string, number>>
  maxTabCount: Ref<number>
  /** 内容区滚动策略：native / none / 自定义滚动组件。 */
  pageScroll: Ref<StackTabsPageScroll>
  /** 内容区上下阴影开关；boolean 同时控制两侧，对象可单独控制。页面内可再通过 useTabScrollShadow 覆盖。 */
  scrollShadow: Ref<TabScrollShadowConfig>
  sessionPrefix: Ref<string>
}

/** sessionStorage 中存储当前激活标签的 key 后缀 */
export const SESSION_TAB_NAME = 'stacktab-active-tab'

export const createTabPanelRuntimeState = (
  options: TabPanelRuntimeStateOptions = {}
): TabPanelRuntimeState => ({
  tabs: ref<ITabItem[]>([]) as Ref<ITabItem[]>,
  caches: shallowRef<string[]>([]),
  components: new Map<string, DefineComponent>(),
  cacheIdsToEvict: new Set<string>(),
  tabIdsToEvict: new Set<string>(),
  refreshKey: ref<number>(0),
  scrollPositionsByPageId: new Map<string, Map<string, ScrollPosition>>(),
  isInitialized: ref<boolean>(false),
  iframeRefreshKeys: ref<Record<string, number>>({}),
  maxTabCount: ref<number>(options.maxTabCount ?? 0),
  pageScroll: shallowRef<StackTabsPageScroll>(options.pageScroll ?? 'none'),
  scrollShadow: ref<TabScrollShadowConfig>(options.scrollShadow ?? true),
  sessionPrefix: ref<string>(options.sessionPrefix ?? '')
})
