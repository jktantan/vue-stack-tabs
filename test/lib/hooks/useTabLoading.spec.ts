// @vitest-environment happy-dom
import { enableAutoUnmount, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'
import { TabEventType, tabEmitterKey } from '@/lib/hooks/useTabEventBus'
import { tabPageContextKey } from '@/lib/hooks/tabPageContext'
import useTabLoading from '@/lib/hooks/useTabLoading'

enableAutoUnmount(afterEach)

const mountPage = (provide: Record<symbol, unknown>, attrs: Record<string, string> = {}) => {
  let controls: ReturnType<typeof useTabLoading> | null = null

  const Page = defineComponent({
    setup() {
      controls = useTabLoading()
      return () => h('div')
    }
  })

  mount(Page, {
    attrs,
    global: { provide }
  })

  return controls as unknown as ReturnType<typeof useTabLoading>
}

describe('useTabLoading', () => {
  it('通过页面上下文把 PAGE_LOADING 发送到所属标签', () => {
    const emit = vi.fn()
    const controls = mountPage({
      [tabEmitterKey as symbol]: { emit },
      [tabPageContextKey as symbol]: { tabId: 'tab-context', pageId: 'page-context' }
    })

    controls.openTabLoading()

    expect(emit).toHaveBeenCalledWith(TabEventType.PAGE_LOADING, {
      tId: 'tab-context',
      value: true
    })
  })

  it('同一 Hook 重复 open 只发一次 true，全部 close 后才发 false', () => {
    const emit = vi.fn()
    const controls = mountPage({
      [tabEmitterKey as symbol]: { emit },
      [tabPageContextKey as symbol]: { tabId: 'tab-count' }
    })

    controls.openTabLoading()
    controls.openTabLoading()
    controls.closeTabLoading()
    controls.closeTabLoading()
    controls.closeTabLoading()

    expect(emit.mock.calls).toEqual([
      [TabEventType.PAGE_LOADING, { tId: 'tab-count', value: true }],
      [TabEventType.PAGE_LOADING, { tId: 'tab-count', value: false }]
    ])
  })

  it('多个 Hook 实例各自维护加载状态，互不清理对方的遮罩', () => {
    const emit = vi.fn()
    const provide = {
      [tabEmitterKey as symbol]: { emit },
      [tabPageContextKey as symbol]: { tabId: 'tab-shared' }
    }
    const first = mountPage(provide)
    const second = mountPage(provide)

    first.openTabLoading()
    second.openTabLoading()
    first.closeTabLoading()
    second.closeTabLoading()
    second.closeTabLoading()

    expect(emit.mock.calls).toEqual([
      [TabEventType.PAGE_LOADING, { tId: 'tab-shared', value: true }],
      [TabEventType.PAGE_LOADING, { tId: 'tab-shared', value: true }],
      [TabEventType.PAGE_LOADING, { tId: 'tab-shared', value: false }],
      [TabEventType.PAGE_LOADING, { tId: 'tab-shared', value: false }]
    ])
  })

  it('未打开加载遮罩的组件卸载时不发送 false', () => {
    const emit = vi.fn()
    let controls: ReturnType<typeof useTabLoading> | null = null
    const Page = defineComponent({
      setup() {
        controls = useTabLoading()
        return () => h('div')
      }
    })
    const wrapper = mount(Page, {
      global: {
        provide: {
          [tabEmitterKey as symbol]: { emit },
          [tabPageContextKey as symbol]: { tabId: 'tab-unmount' }
        }
      }
    })
    controls!.openTabLoading()
    controls!.closeTabLoading()
    emit.mockClear()

    wrapper.unmount()

    expect(emit).not.toHaveBeenCalled()
  })

  it('打开状态下卸载组件会关闭自身的加载状态', () => {
    const emit = vi.fn()
    let controls: ReturnType<typeof useTabLoading> | null = null
    const Page = defineComponent({
      setup() {
        controls = useTabLoading()
        return () => h('div')
      }
    })
    const wrapper = mount(Page, {
      global: {
        provide: {
          [tabEmitterKey as symbol]: { emit },
          [tabPageContextKey as symbol]: { tabId: 'tab-unmount-open' }
        }
      }
    })
    controls!.openTabLoading()
    controls!.openTabLoading()
    emit.mockClear()

    wrapper.unmount()

    expect(emit.mock.calls).toEqual([
      [TabEventType.PAGE_LOADING, { tId: 'tab-unmount-open', value: false }]
    ])
  })

  it('兼容旧版 attrs.tId 注入', () => {
    const emit = vi.fn()
    const controls = mountPage({ [tabEmitterKey as symbol]: { emit } }, { tId: 'tab-attrs' })

    controls.openTabLoading()
    controls.closeTabLoading()

    expect(emit.mock.calls).toEqual([
      [TabEventType.PAGE_LOADING, { tId: 'tab-attrs', value: true }],
      [TabEventType.PAGE_LOADING, { tId: 'tab-attrs', value: false }]
    ])
  })
})
