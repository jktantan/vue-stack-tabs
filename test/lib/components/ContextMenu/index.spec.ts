// @vitest-environment happy-dom
import { mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { IContextMenu, ITabItem } from '@/lib/model/TabModel'
import ContextMenu from '@/lib/components/ContextMenu/index.vue'

const refreshTabMock = vi.fn()
const refreshAllTabsMock = vi.fn()
const closeTabMock = vi.fn()
const closeAllTabsMock = vi.fn()
const openInNewWindowMock = vi.fn()
const removeLeftTabsMock = vi.fn()
const removeRightTabsMock = vi.fn()
const removeOtherTabsMock = vi.fn()

vi.mock('vue-i18n-lite', () => ({
  useI18n: () => ({
    t: (key: string) => key
  })
}))

vi.mock('@/lib/hooks/useTabActions', () => ({
  default: () => ({
    closeTab: closeTabMock,
    closeAllTabs: closeAllTabsMock,
    refreshTab: refreshTabMock,
    refreshAllTabs: refreshAllTabsMock,
    openInNewWindow: openInNewWindowMock
  })
}))

vi.mock('@/lib/hooks/useTabPanel', () => ({
  default: () => ({
    removeLeftTabs: removeLeftTabsMock,
    removeRightTabs: removeRightTabsMock,
    removeOtherTabs: removeOtherTabsMock
  })
}))

vi.mock('@/lib/utils/scrollUtils', () => ({
  getMaxZIndex: () => 100,
  invalidateZIndexCache: () => undefined
}))

function makeTab(overrides: Partial<ITabItem> = {}): ITabItem {
  return {
    id: 'tab-1',
    title: 'Dashboard',
    closable: true,
    refreshable: true,
    iframe: false,
    active: true,
    pages: { list: () => [] } as unknown as ITabItem['pages'],
    ...overrides
  }
}

function mountMenu(contextMenu: IContextMenu[] = [], extraProps: Record<string, unknown> = {}) {
  return mount(ContextMenu, {
    props: {
      index: 0,
      left: 12,
      top: 24,
      tabItem: makeTab(),
      max: 2,
      contextMenu,
      ...extraProps
    },
    attachTo: document.body
  })
}

beforeEach(() => {
  document.body.innerHTML = ''
  refreshTabMock.mockReset()
  refreshAllTabsMock.mockReset()
  closeTabMock.mockReset()
  closeAllTabsMock.mockReset()
  openInNewWindowMock.mockReset()
  removeLeftTabsMock.mockReset()
  removeRightTabsMock.mockReset()
  removeOtherTabsMock.mockReset()
})

describe('ContextMenu accessibility', () => {
  it('根节点是 menu，菜单项是 menuitem button，并自动聚焦第一个可用项', async () => {
    const wrapper = mountMenu()

    expect(wrapper.get('[role="menu"]').attributes('tabindex')).toBe('-1')
    const items = wrapper.findAll('[role="menuitem"]')
    expect(items.length).toBeGreaterThan(0)
    expect(document.activeElement).toBe(items[0]?.element)
  })

  it('Escape 关闭菜单', async () => {
    const wrapper = mountMenu()

    await wrapper.get('[role="menu"]').trigger('keydown', { key: 'Escape' })

    expect(wrapper.emitted('close')).toHaveLength(1)
  })

  it('Escape 关闭菜单后恢复焦点到触发 tab', async () => {
    const trigger = document.createElement('button')
    document.body.append(trigger)
    const wrapper = mountMenu([], { restoreFocusElement: trigger })

    await wrapper.get('[role="menu"]').trigger('keydown', { key: 'Escape' })
    await wrapper.vm.$nextTick()

    expect(wrapper.emitted('close')).toHaveLength(1)
    expect(document.activeElement).toBe(trigger)
  })

  it('点击菜单项关闭菜单后恢复焦点到触发 tab', async () => {
    const trigger = document.createElement('button')
    document.body.append(trigger)
    const wrapper = mountMenu([], { restoreFocusElement: trigger })

    await wrapper.get('[role="menuitem"]').trigger('click')
    await wrapper.vm.$nextTick()

    expect(wrapper.emitted('close')).toHaveLength(1)
    expect(document.activeElement).toBe(trigger)
  })

  it('点击关闭当前 tab 后触发元素被移除时聚焦新的 active tab', async () => {
    const trigger = document.createElement('button')
    trigger.setAttribute('role', 'tab')
    trigger.setAttribute('aria-selected', 'false')
    document.body.append(trigger)

    const nextActiveTab = document.createElement('button')
    nextActiveTab.setAttribute('role', 'tab')
    nextActiveTab.setAttribute('aria-selected', 'true')
    document.body.append(nextActiveTab)
    closeTabMock.mockImplementationOnce(() => {
      trigger.remove()
    })
    const wrapper = mountMenu([], { restoreFocusElement: trigger })

    const closeItem = wrapper
      .findAll('[role="menuitem"]')
      .find((item) => item.text().includes('VueStackTab.close'))
    await closeItem?.trigger('click')
    await wrapper.vm.$nextTick()

    expect(closeTabMock).toHaveBeenCalledWith('tab-1')
    expect(document.activeElement).toBe(nextActiveTab)
  })

  it('ArrowDown 和 ArrowUp 在可用菜单项间移动焦点', async () => {
    const wrapper = mountMenu()
    const menu = wrapper.get('[role="menu"]')
    const items = wrapper.findAll<HTMLButtonElement>('[role="menuitem"]:not(:disabled)')

    expect(document.activeElement).toBe(items[0]?.element)

    await menu.trigger('keydown', { key: 'ArrowDown' })
    expect(document.activeElement).toBe(items[1]?.element)

    await menu.trigger('keydown', { key: 'ArrowUp' })
    expect(document.activeElement).toBe(items[0]?.element)
  })

  it('Home、End 和方向键只在可用菜单项间移动焦点', async () => {
    const wrapper = mountMenu()
    const menu = wrapper.get('[role="menu"]')
    const enabledItems = wrapper.findAll<HTMLButtonElement>('[role="menuitem"]:not(:disabled)')
    const disabledItem = wrapper.get<HTMLButtonElement>('[role="menuitem"]:disabled')

    await menu.trigger('keydown', { key: 'End' })
    expect(document.activeElement).toBe(enabledItems.at(-1)?.element)

    await menu.trigger('keydown', { key: 'Home' })
    expect(document.activeElement).toBe(enabledItems[0]?.element)

    enabledItems[2]?.element.focus()
    await menu.trigger('keydown', { key: 'ArrowDown' })

    expect(document.activeElement).not.toBe(disabledItem.element)
    expect(document.activeElement).toBe(enabledItems[3]?.element)
  })

  it('ArrowUp 从菜单根节点聚焦到最后一个可用菜单项', async () => {
    const wrapper = mountMenu()
    const menu = wrapper.get<HTMLElement>('[role="menu"]')
    const items = wrapper.findAll<HTMLButtonElement>('[role="menuitem"]:not(:disabled)')

    menu.element.focus()
    await menu.trigger('keydown', { key: 'ArrowUp' })

    expect(document.activeElement).toBe(items.at(-1)?.element)
  })

  it('自定义菜单分隔线使用 separator 语义', () => {
    const wrapper = mountMenu([
      {
        key: 'pin-tab',
        title: 'Pin tab',
        callback: vi.fn(),
        disabled: () => false
      }
    ])

    const separator = wrapper.get('[role="separator"]')

    expect(separator.classes()).toContain('divider')
    expect(separator.attributes('aria-orientation')).toBe('horizontal')
  })

  it('未设置 key 的自定义菜单 fallback key 不包含 index', () => {
    const wrapper = mountMenu([
      {
        title: 'Duplicate',
        icon: 'stack-tab__icon stack-tab__icon--pin stack-tab__icon--mask',
        callback: vi.fn(),
        disabled: () => false
      }
    ])

    const keys = wrapper.findAll('[data-menu-key]').map((item) => item.attributes('data-menu-key'))

    expect(keys).toEqual(['Duplicate-stack-tab__icon stack-tab__icon--pin stack-tab__icon--mask'])
  })

  it('内置菜单按固定顺序渲染图标，iframe 标签追加新窗口打开项', async () => {
    const wrapper = mountMenu([], {
      index: 1,
      max: 3,
      tabItem: makeTab({ iframe: true, url: 'https://example.com/report' })
    })
    const items = wrapper.findAll('[role="menuitem"]')

    expect(items.map((item) => item.text())).toEqual([
      'VueStackTab.reload',
      'VueStackTab.reloadAll',
      'VueStackTab.close',
      'VueStackTab.closeLeft',
      'VueStackTab.closeRight',
      'VueStackTab.closeOthers',
      'VueStackTab.closeAll',
      'VueStackTab.openInNewWindow'
    ])
    expect(items.map((item) => item.get('.stack-tab__context-menu-icon').classes().at(-2))).toEqual(
      [
        'stack-tab__icon--reload',
        'stack-tab__icon--reload-all',
        'stack-tab__icon--close',
        'stack-tab__icon--close-lefts',
        'stack-tab__icon--close-rights',
        'stack-tab__icon--close-others',
        'stack-tab__icon--close-all',
        'stack-tab__icon--open'
      ]
    )
    expect(items.some((item) => item.attributes('disabled') !== undefined)).toBe(false)

    await items[7]?.trigger('click')

    expect(openInNewWindowMock).toHaveBeenCalledWith('tab-1')
    expect(wrapper.emitted('close')).toHaveLength(1)
  })

  it('自定义菜单使用稳定 key 并点击后关闭菜单', async () => {
    const customCallback = vi.fn()
    const wrapper = mountMenu([
      {
        key: 'pin-tab',
        title: 'Pin tab',
        callback: customCallback,
        disabled: () => false
      }
    ])

    await wrapper.get('[data-menu-key="pin-tab"]').trigger('click')

    expect(customCallback).toHaveBeenCalledWith('tab-1')
    expect(wrapper.emitted('close')).toHaveLength(1)
  })
})
