/**
 * 滚动工具函数
 *
 * 职责：页面/标签切换时保存与恢复滚动位置，以及 z-index 计算
 * 使用：useTabPanel 的 scrollPositionsByPageId、TabHeader 滚动条
 */

/**
 * 将指定容器滚动到 (left, top)，支持 smooth
 */
export const scrollTo = ({
  wrap,
  left = 0,
  top = 0,
  smooth = true
}: {
  wrap: HTMLElement | null
  left?: number
  top?: number
  smooth?: boolean
}) => {
  if (!wrap) return

  wrap.scrollTo({
    left,
    top,
    behavior: smooth ? 'smooth' : 'auto'
  })
}

/** 将指定元素滚动到容器可视区域内，支持 block/inline 对齐方式 */
export function scrollIntoView({
  el,
  wrap,
  block = 'start',
  inline = 'nearest'
}: {
  el: HTMLElement
  wrap: HTMLElement | null
  block?: ScrollLogicalPosition
  inline?: ScrollLogicalPosition
}) {
  if (!el || !wrap) return

  el.scrollIntoView({ behavior: 'smooth', block, inline })
}

const Z_INDEX_CEILING = 89999

/**
 * 缓存条目：保存某选择器下最近一次的最大 z-index 结果。
 * 在 Z_INDEX_CACHE_TTL 毫秒内的重复请求直接复用，避免反复遍历 DOM。
 */
interface ZIndexCacheEntry {
  value: number
  timestamp: number
}

const Z_INDEX_CACHE_TTL = 100
const zIndexCache = new Map<string, ZIndexCacheEntry>()

/** 在用户主动布局变化后调用，使缓存失效 */
export const invalidateZIndexCache = (selector?: string): void => {
  if (selector === undefined) {
    zIndexCache.clear()
    return
  }
  zIndexCache.delete(selector)
}

/**
 * 获取指定选择器下元素的最大 z-index + 1，用于最大化时置顶。
 * 同一选择器在 Z_INDEX_CACHE_TTL 毫秒内的重复请求会复用上次结果，避免重复 querySelectorAll / getComputedStyle。
 * 当 DOM 结构发生显著变化时，请调用 invalidateZIndexCache 让缓存失效。
 */
export const getMaxZIndex = (key = '.stack-tab__container *'): number => {
  const now = Date.now()
  const cached = zIndexCache.get(key)
  if (cached && now - cached.timestamp < Z_INDEX_CACHE_TTL) {
    return cached.value
  }

  const elements = document.querySelectorAll(key)
  let max = 0
  for (let i = 0; i < elements.length; i++) {
    const z = +window.getComputedStyle(elements[i]!).zIndex || 0
    if (z < Z_INDEX_CEILING && z > max) max = z
  }
  const value = max + 1
  zIndexCache.set(key, { value, timestamp: now })
  return value
}
