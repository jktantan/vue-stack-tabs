import { onUnmounted } from 'vue'
import { TabEventType, useTabEmitter } from '../hooks/useTabEventBus'
import { resolveTabPageContext } from './tabPageContext'

/**
 * useTabLoading - 标签内页面加载状态 Hook
 *
 * 职责：通过 PAGE_LOADING 事件控制 PageLoading 组件的显示/隐藏
 * 使用范围：标签内的页面组件；tabId 由缓存包装组件 provide，
 * 页面通过 tabPageContext 解析（兼容旧版 attrs / props 注入）。
 */
export default () => {
  const emitter = useTabEmitter()
  const pageContext = resolveTabPageContext()
  const getTabId = () => pageContext?.tabId ?? ''
  // 每个 Hook 实例独立计数：重复 open 不重复通知，只有最后一次 close 才隐藏，
  // 避免同一标签内多个异步任务或组件互相清理 loading 遮罩。
  let pendingCount = 0
  const emitLoading = (value: boolean) => {
    emitter.emit(TabEventType.PAGE_LOADING, { tId: getTabId(), value })
  }
  onUnmounted(() => {
    if (pendingCount === 0) return
    pendingCount = 0
    emitLoading(false)
  })
  /** 显示加载遮罩 */
  const openTabLoading = () => {
    pendingCount += 1
    if (pendingCount === 1) emitLoading(true)
  }

  /** 隐藏加载遮罩 */
  const closeTabLoading = () => {
    if (pendingCount === 0) return
    pendingCount -= 1
    if (pendingCount === 0) emitLoading(false)
  }
  return { openTabLoading, closeTabLoading }
}
