// @vitest-environment happy-dom
import { enableAutoUnmount, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, nextTick, ref } from 'vue'
import type { Component, VNode } from 'vue'
import type { RouteLocationNormalizedLoaded } from 'vue-router'
import StackKeepAlive from '@/lib/components/StackKeepAlive/StackKeepAlive.vue'
import type { StackTabsPageResolver } from '@/lib/model/PageResolver'

const caches = ref<string[]>([])
const refreshKey = ref(0)
const activeCacheKey = ref('')
const activePageRefreshVersion = ref(0)
const addPageMock = vi.fn()

enableAutoUnmount(afterEach)

vi.mock('@/lib/hooks/useTabPanel', () => ({
  default: () => ({
    caches,
    refreshKey,
    activeCacheKey,
    activePageRefreshVersion,
    getPageRefreshVersion: (pageId: string) =>
      pageId === activeCacheKey.value ? activePageRefreshVersion.value : 0,
    addPage: addPageMock
  })
}))

interface RouterViewSlotProps {
  Component: VNode
  route: RouteLocationNormalizedLoaded
}

function makeRoute(path = '/dashboard'): RouteLocationNormalizedLoaded {
  return {
    path,
    matched: [{ path }] as RouteLocationNormalizedLoaded['matched'],
    query: {},
    params: {},
    hash: '',
    fullPath: path,
    name: undefined,
    meta: {},
    redirectedFrom: undefined
  }
}

let pageMountedCount = 0

const PageComponent = defineComponent({
  name: 'PageComponent',
  setup() {
    pageMountedCount += 1
    return () => h('section', { 'data-test': 'page-component' }, 'page')
  }
})

let wrappedInstanceId = 0

const WrappedPage = defineComponent({
  name: 'WrappedCachePage',
  props: {
    vnode: {
      type: Object,
      required: false,
      default: undefined
    }
  },
  emits: ['onLoaded'],
  setup(props, { emit }) {
    const instanceId = ++wrappedInstanceId

    return () =>
      h(
        'article',
        {
          'data-test': 'wrapped-page',
          'data-instance-id': String(instanceId),
          'data-has-vnode': props.vnode ? 'true' : 'false',
          onClick: () => emit('onLoaded')
        },
        'wrapped'
      )
  }
})

const WrappedPageRendering = defineComponent({
  name: 'WrappedCachePageRendering',
  props: {
    vnode: {
      type: Object,
      required: false,
      default: undefined
    }
  },
  setup(props) {
    return () =>
      h(
        'article',
        { 'data-test': 'wrapped-page-rendered' },
        props.vnode ? [props.vnode as VNode] : []
      )
  }
})

const FallbackPage = defineComponent({
  name: 'FallbackPage',
  props: {
    route: {
      type: Object,
      required: false,
      default: undefined
    }
  },
  setup() {
    return () => h('p', { 'data-test': 'page-fallback' }, 'forbidden')
  }
})

const BareFallbackPage = defineComponent({
  name: 'BareFallbackPage',
  setup() {
    return () => h('p', { 'data-test': 'bare-fallback' }, 'bare')
  }
})

const TransitionStub = defineComponent({
  name: 'Transition',
  props: {
    name: String,
    appear: Boolean,
    mode: String
  },
  setup(props, { slots }) {
    return () =>
      h(
        'div',
        {
          'data-test': 'transition-stub',
          'data-transition-name': props.name,
          'data-transition-appear': String(props.appear),
          'data-transition-mode': props.mode
        },
        slots.default?.()
      )
  }
})

const RouterViewStub = defineComponent({
  name: 'RouterView',
  setup(_, { slots }) {
    const slotProps: RouterViewSlotProps = {
      Component: h(PageComponent),
      route: makeRoute()
    }

    return () => h('div', { 'data-test': 'router-view-stub' }, slots.default?.(slotProps))
  }
})

function mountKeepAlive(transitionName = 'stack-tab-swap', pageResolver?: StackTabsPageResolver) {
  return mount(StackKeepAlive, {
    props: {
      transitionName,
      ...(pageResolver ? { pageResolver } : {})
    },
    global: {
      stubs: {
        RouterView: RouterViewStub,
        transition: TransitionStub,
        KeepAlive: false
      }
    }
  })
}

beforeEach(() => {
  caches.value = ['cache-a']
  refreshKey.value = 7
  activeCacheKey.value = 'cache-a'
  activePageRefreshVersion.value = 0
  addPageMock.mockReset()
  wrappedInstanceId = 0
  pageMountedCount = 0
  addPageMock.mockReturnValue(WrappedPage as Component)
})

describe('StackKeepAlive', () => {
  it('通过 router-view slot 调用 addPage 并渲染包装后的缓存页面', () => {
    const wrapper = mountKeepAlive()

    expect(addPageMock).toHaveBeenCalledTimes(1)
    expect(addPageMock.mock.calls[0]?.[0]).toMatchObject({ path: '/dashboard' })
    expect(addPageMock.mock.calls[0]?.[1]).toBeTruthy()
    expect(wrapper.find('[data-test="wrapped-page"]').exists()).toBe(true)
    expect(wrapper.find('[data-test="wrapped-page"]').attributes('data-has-vnode')).toBe('true')
  })

  it('activeCacheKey 变化时重建缓存页实例但不重复调用 addPage', async () => {
    const wrapper = mountKeepAlive()
    await nextTick()

    expect(addPageMock).toHaveBeenCalledTimes(1)

    const firstInstanceId = wrapper
      .find('[data-test="wrapped-page"]')
      .attributes('data-instance-id')

    activeCacheKey.value = 'cache-b'
    await nextTick()

    const secondInstanceId = wrapper
      .find('[data-test="wrapped-page"]')
      .attributes('data-instance-id')

    expect(secondInstanceId).not.toBe(firstInstanceId)
    expect(addPageMock).toHaveBeenCalledTimes(1)
  })

  it('refreshKey 变化时重新调用 addPage，但不影响当前缓存 key', async () => {
    const wrapper = mountKeepAlive()
    await nextTick()

    expect(addPageMock).toHaveBeenCalledTimes(1)

    const firstInstanceId = wrapper
      .find('[data-test="wrapped-page"]')
      .attributes('data-instance-id')

    refreshKey.value = 8
    await nextTick()

    const secondInstanceId = wrapper
      .find('[data-test="wrapped-page"]')
      .attributes('data-instance-id')

    expect(secondInstanceId).toBe(firstInstanceId)
    expect(addPageMock).toHaveBeenCalledTimes(2)
  })

  it('把缓存页 onLoaded 事件转发为 loaded', async () => {
    const wrapper = mountKeepAlive()

    await wrapper.find('[data-test="wrapped-page"]').trigger('click')

    expect(wrapper.emitted('loaded')).toHaveLength(1)
  })

  it('pageResolver 返回组件时替换渲染内容，不实例化路由页面', async () => {
    addPageMock.mockReturnValue(WrappedPageRendering as Component)
    const pageResolver = vi.fn(() => FallbackPage)
    const wrapper = mountKeepAlive('stack-tab-swap', pageResolver)
    await nextTick()

    expect(pageResolver).toHaveBeenCalledWith(expect.objectContaining({ path: '/dashboard' }))
    expect(wrapper.find('[data-test="page-fallback"]').exists()).toBe(true)
    expect(wrapper.find('[data-test="page-component"]').exists()).toBe(false)
    expect(pageMountedCount).toBe(0)
  })

  it('pageResolver 返回未声明 route prop 的组件时，不把 route 透传到根元素', async () => {
    addPageMock.mockReturnValue(WrappedPageRendering as Component)
    const wrapper = mountKeepAlive('stack-tab-swap', () => BareFallbackPage)
    await nextTick()

    const root = wrapper.find('[data-test="bare-fallback"]')
    expect(root.exists()).toBe(true)
    expect(root.attributes('route')).toBeUndefined()
  })

  it('pageResolver 返回声明了 route prop 的组件时，仍注入当前 route', async () => {
    addPageMock.mockReturnValue(WrappedPageRendering as Component)
    const wrapper = mountKeepAlive('stack-tab-swap', () => FallbackPage)
    await nextTick()

    const page = wrapper.findComponent(FallbackPage)
    expect(page.props('route')).toMatchObject({ path: '/dashboard' })
  })

  it('pageResolver 返回 VNode 时原样渲染，不额外注入 route', async () => {
    addPageMock.mockReturnValue(WrappedPageRendering as Component)
    const customVNode = h('p', { 'data-test': 'resolver-vnode' }, 'custom')
    const wrapper = mountKeepAlive('stack-tab-swap', () => customVNode)
    await nextTick()

    const root = wrapper.find('[data-test="resolver-vnode"]')
    expect(root.exists()).toBe(true)
    expect(root.attributes('route')).toBeUndefined()
  })

  it('pageResolver 返回空时继续渲染路由匹配页面', async () => {
    addPageMock.mockReturnValue(WrappedPageRendering as Component)
    const wrapper = mountKeepAlive('stack-tab-swap', () => null)
    await nextTick()

    expect(wrapper.find('[data-test="page-component"]').exists()).toBe(true)
    expect(wrapper.find('[data-test="page-fallback"]').exists()).toBe(false)
    expect(pageMountedCount).toBe(1)
  })

  it('pageResolver 在无关重渲染时复用解析结果，不新建 VNode', async () => {
    addPageMock.mockReturnValue(WrappedPageRendering as Component)
    const pageResolver = vi.fn(() => FallbackPage)
    const wrapper = mountKeepAlive('stack-tab-swap', pageResolver)
    await nextTick()

    expect(pageResolver).toHaveBeenCalledTimes(1)
    const firstVNode = wrapper.findComponent(WrappedPageRendering).props('vnode')

    await wrapper.setProps({ transitionName: 'another-transition' })
    await nextTick()

    expect(pageResolver).toHaveBeenCalledTimes(1)
    expect(wrapper.findComponent(WrappedPageRendering).props('vnode')).toBe(firstVNode)
  })

  it('pageResolver 依赖的响应式状态变化时会重新解析', async () => {
    addPageMock.mockReturnValue(WrappedPageRendering as Component)
    const allowed = ref(false)
    const pageResolver = vi.fn(() => (allowed.value ? FallbackPage : BareFallbackPage))
    const wrapper = mountKeepAlive('stack-tab-swap', pageResolver)
    await nextTick()

    expect(wrapper.find('[data-test="bare-fallback"]').exists()).toBe(true)

    allowed.value = true
    await nextTick()

    expect(wrapper.find('[data-test="page-fallback"]').exists()).toBe(true)
    expect(pageResolver).toHaveBeenCalledTimes(2)
  })

  it('把页面转场配置传给 transition', () => {
    const wrapper = mountKeepAlive('custom-transition')
    const transition = wrapper.find('[data-test="transition-stub"]')

    expect(transition.attributes('data-transition-name')).toBe('custom-transition')
    expect(transition.attributes('data-transition-appear')).toBe('true')
    expect(transition.attributes('data-transition-mode')).toBe('out-in')
    expect(wrapper.find('[data-test="wrapped-page"]').exists()).toBe(true)
  })
})
