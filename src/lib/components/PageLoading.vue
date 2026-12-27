<!--
  PageLoading - 页面加载遮罩

  职责：监听 PAGE_LOADING 事件，按 tabId 显示/隐藏 loading 遮罩
  使用：在 useTabPanel 的 cache 组件内按 tab 渲染
-->
<template>
  <div
    v-if="isLoading"
    class="stack-tab-loading__mask"
    role="status"
    aria-live="polite"
    :aria-label="t('VueStackTab.loading')"
    :style="{ zIndex: loadingZIndex }"
  >
    <div class="stack-tab-loading__spin" aria-hidden="true" />
  </div>
</template>
<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n-lite'
import { TabEventType, useTabEmitter } from '../hooks/useTabEventBus'
import { getMaxZIndex, invalidateZIndexCache } from '../utils/scrollUtils'

/** 遮罩显示时的层叠值；只在显示时计算一次，避免每次重渲染都全量扫描 DOM。 */
const loadingZIndex = ref(0)
const props = withDefaults(
  defineProps<{
    /** 当前标签 id，用于过滤 PAGE_LOADING 事件 / Current tab id, used to filter PAGE_LOADING events */
    tabId: string
    /**
     * 受控显示。
     *
     * 传入时忽略 PAGE_LOADING 事件，用于导航占位等没有页面实例的场景；
     * 不传时保持原有事件驱动行为。
     */
    visible?: boolean
  }>(),
  { visible: undefined }
)
const { t } = useI18n()
const emitter = useTabEmitter()
/**
 * 页面内 useTabLoading() 驱动的进行中计数。
 * 每个打开者贡献一个计数，任一关闭不会提前撤掉其他任务的遮罩。
 */
const eventLoadingCount = ref(0)
/** 是否显示 loading 遮罩：受控值优先，否则跟随事件 */
const isLoading = computed<boolean>(() => props.visible ?? eventLoadingCount.value > 0)
watch(
  isLoading,
  (loading) => {
    if (!loading) return
    // 遮罩显隐会改变 .stack-tab__cache-page-wrapper 子树层叠，先失效缓存再读取避免旧值。
    invalidateZIndexCache('.stack-tab__cache-page-wrapper *')
    loadingZIndex.value = getMaxZIndex('.stack-tab__cache-page-wrapper *')
  },
  { immediate: true }
)
/** 处理 PAGE_LOADING 事件，仅当 tId 匹配时更新 */
const handleLoadingEvent = (payload: { tId: string; value: boolean }) => {
  // 受控模式下事件不应覆盖外部传入的状态
  if (props.visible !== undefined) return
  if (payload.tId !== props.tabId) return
  if (payload.value) {
    eventLoadingCount.value += 1
  } else {
    eventLoadingCount.value = Math.max(0, eventLoadingCount.value - 1)
  }
}
let subscribed = false
const subscribe = () => {
  if (subscribed) return
  subscribed = true
  emitter.on(TabEventType.PAGE_LOADING, handleLoadingEvent)
}
const unsubscribe = () => {
  if (!subscribed) return
  subscribed = false
  emitter.off(TabEventType.PAGE_LOADING, handleLoadingEvent)
}
// 受控模式不需要订阅；传入 undefined 切回事件驱动时再补订阅。
const syncSubscription = () => {
  if (props.visible === undefined) subscribe()
  else unsubscribe()
}
syncSubscription()
watch(() => props.visible, syncSubscription)
onUnmounted(unsubscribe)
</script>
