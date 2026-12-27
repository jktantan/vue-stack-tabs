<!--
  StackCacheRenderer - 内部缓存组件解析层

  职责：
  - 接收 router-view slot 提供的 route 与 Component
  - 仅在 route/component 身份变化时调用 useTabPanel.addPage
  - 通过 scoped slot 暴露包装组件，确保真正的缓存页仍是 keep-alive 的直接子节点

  注意：
  - 这是内部组件，暂不从 src/lib/index.ts 导出
  - 不负责 transition、keep-alive、TabHeader、iframe 或 session 初始化
-->
<script lang="ts" setup>
import { computed, h, isVNode, shallowRef, watch } from 'vue'
import type { Component, DefineComponent, VNode } from 'vue'
import type { RouteLocationNormalizedLoaded } from 'vue-router'
import useTabPanel from '../../hooks/useTabPanel'
import type { StackTabsPageResolver } from '../../model/PageResolver'
import { getEmptyPlaceholderComponent } from './emptyPlaceholder'

interface StackCacheRendererProps {
  /** 当前路由对象 / Current route object */
  route: RouteLocationNormalizedLoaded
  /** 当前路由匹配到的组件 VNode，可能为空 / VNode of the component matched by the route, may be null */
  component?: VNode | null
  /** 可选的页签内容解析器，按路由替换渲染内容 / Optional resolver overriding the rendered page per route */
  pageResolver?: StackTabsPageResolver
}

interface StackCacheRendererSlotProps {
  wrappedComponent: DefineComponent
  activeCacheKey: string
  component?: VNode | null
  vnode?: VNode | null
}

const props = defineProps<StackCacheRendererProps>()

defineSlots<{
  default(props: StackCacheRendererSlotProps): unknown
}>()

const { refreshKey, activeCacheKey, addPage } = useTabPanel()

const wrappedComponent = shallowRef<DefineComponent>(getEmptyPlaceholderComponent())

const getComponentIdentity = (component?: VNode | null): unknown => {
  return component?.type ?? component
}

/**
 * 只为显式声明了 `route` prop 的解析结果注入路由，避免把对象透传到 DOM 或多根组件。
 * 返回 VNode 时由调用方自行控制 props，不在此处追加。
 */
const getPageResolverProps = (
  component: Component,
  route: RouteLocationNormalizedLoaded
): Record<string, unknown> => {
  const declaredProps = (component as { props?: unknown }).props
  if (Array.isArray(declaredProps) && declaredProps.includes('route')) {
    return { route }
  }
  if (
    declaredProps &&
    typeof declaredProps === 'object' &&
    Object.prototype.hasOwnProperty.call(declaredProps, 'route')
  ) {
    return { route }
  }
  return {}
}

// 在 computed 中解析并缓存 VNode：无关的父级重渲染复用同一 VNode，避免缓存页反复
// cloneVNode；同时保留对 route、pageResolver 及其内部响应式依赖的跟踪。
const resolvedVNode = computed<VNode | null | undefined>(() => {
  const route = props.route
  const resolved = props.pageResolver?.(route)
  if (!resolved) return props.component
  return isVNode(resolved) ? resolved : h(resolved, getPageResolverProps(resolved, route))
})

watch(
  [() => props.route.fullPath, () => getComponentIdentity(props.component), () => refreshKey.value],
  () => {
    wrappedComponent.value = addPage(props.route, props.component)
  },
  { immediate: true }
)
</script>

<template>
  <slot
    :wrapped-component="wrappedComponent"
    :active-cache-key="activeCacheKey"
    :component="component"
    :vnode="resolvedVNode"
  />
</template>
