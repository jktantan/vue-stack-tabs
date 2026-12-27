// @vitest-environment happy-dom
import { mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, nextTick, ref, type Ref } from 'vue'
import { Stack, type ITabItem, type ITabPage } from '@/lib/model/TabModel'
import { useIframeManager } from '@/lib/hooks/useIframeManager'

const makeFrame = (id: string, active: boolean): ITabItem => ({
  id,
  iframe: true,
  active,
  closable: true,
  refreshable: true,
  title: id,
  url: `https://example.com/${id}`,
  pages: new Stack<ITabPage>()
})

const setup = (tabs: ITabItem[]) => {
  const tabRef: Ref<ITabItem[]> = ref([])
  tabRef.value = tabs
  const refreshKeys = ref<Record<string, number>>({})
  const timeout = ref(1000)
  let manager!: ReturnType<typeof useIframeManager>
  const Host = defineComponent({
    setup() {
      manager = useIframeManager({
        tabs: tabRef,
        iframeRefreshKeys: refreshKeys,
        iframeLoadTimeout: timeout,
        t: (key: string) => key
      })
      return () => h('div')
    }
  })
  const wrapper = mount(Host)
  return { manager, tabRef, refreshKeys, wrapper }
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('useIframeManager.retryIframe', () => {
  it('激活中的 iframe 重试只触发一次 loading 计时器', async () => {
    const { manager, refreshKeys, wrapper } = setup([makeFrame('frame-a', true)])
    const timerSpy = vi.spyOn(globalThis, 'setTimeout')
    const clearSpy = vi.spyOn(globalThis, 'clearTimeout')

    manager.retryIframe('frame-a')
    await nextTick()

    expect(refreshKeys.value['frame-a']).toBe(1)
    expect(manager.shouldShowIframeLoading('frame-a')).toBe(true)
    expect(timerSpy).toHaveBeenCalledTimes(1)
    expect(clearSpy).toHaveBeenCalledTimes(1)
    wrapper.unmount()
  })

  it('非激活 iframe 重试只更新刷新键，不提前进入 loading', async () => {
    const { manager, refreshKeys, wrapper } = setup([
      makeFrame('frame-a', true),
      makeFrame('frame-b', false)
    ])
    const timerSpy = vi.spyOn(globalThis, 'setTimeout')

    manager.retryIframe('frame-b')
    await nextTick()

    expect(refreshKeys.value['frame-b']).toBe(1)
    expect(manager.getIframeLoadState('frame-b').status).toBe('idle')
    expect(manager.shouldShowIframeLoading('frame-b')).toBe(false)
    expect(timerSpy).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('已经移除的 iframe 重试不会重建状态或计时器', async () => {
    const { manager, tabRef, refreshKeys, wrapper } = setup([makeFrame('frame-a', true)])
    tabRef.value = [makeFrame('frame-other', true)]
    await nextTick()
    const timerSpy = vi.spyOn(globalThis, 'setTimeout')

    manager.retryIframe('frame-a')
    await nextTick()

    expect(refreshKeys.value['frame-a']).toBeUndefined()
    expect(manager.getIframeLoadState('frame-a').status).toBe('idle')
    expect(timerSpy).not.toHaveBeenCalled()
    wrapper.unmount()
  })
})
