<!--
  ContextMenu - 标签右键菜单

  职责：刷新、关闭、关闭左侧/右侧/其他/全部、新窗口打开（iframe），以及自定义菜单项
  扩展：通过 contextMenu prop 传入 IContextMenu[] 添加自定义项
-->
<template>
  <div
    ref="menuElementRef"
    class="stack-tab__context-menu"
    role="menu"
    tabindex="-1"
    :style="{
      left: `${menuPosition.left}px`,
      top: `${menuPosition.top}px`,
      'z-index': menuZIndexValue
    }"
    @keydown="handleMenuKeydown"
  >
    <context-menu-item
      v-for="item in builtinMenuItems"
      :key="item.key"
      :icon="item.icon"
      :title="item.title"
      :disabled="item.disabled"
      @click="handleMenuItemClick(item.action)"
    />
    <div
      v-if="contextMenu !== undefined && contextMenu.length > 0"
      class="divider div-transparent"
      role="separator"
      aria-orientation="horizontal"
    ></div>
    <context-menu-item
      v-for="item in contextMenu"
      :key="getCustomMenuKey(item)"
      :data-menu-key="getCustomMenuKey(item)"
      :icon="item.icon"
      :title="item.title"
      :disabled="item.disabled(tabItem)"
      @click="handleMenuItemClick(() => !item.disabled(tabItem) && item.callback(tabItem.id))"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, ref, onMounted, reactive, nextTick } from 'vue'
import type { ITabItem, IContextMenu } from '../../model/TabModel'
import { useI18n } from 'vue-i18n-lite'
import { getMaxZIndex, invalidateZIndexCache } from '../../utils/scrollUtils'
import useTabActions from '../../hooks/useTabActions'
import useTabPanel from '../../hooks/useTabPanel'
import ContextMenuItem from './ContextMenuItem.vue'

const props = withDefaults(
  defineProps<{
    /** 触发右键菜单的标签序号 / Index of the tab that triggered the context menu */
    index: number
    /** 菜单左边界坐标（px），默认 0 / Menu left position in px (default: 0) */
    left?: number
    /** 菜单上边界坐标（px），默认 0 / Menu top position in px (default: 0) */
    top?: number
    /** 自定义菜单项列表，默认空数组 / Custom menu items (default: empty array) */
    contextMenu?: Array<IContextMenu>
    /** 菜单关闭后需要恢复焦点的元素 / Element to restore focus to after the menu closes */
    restoreFocusElement?: HTMLElement | null
    /** 当前操作的目标标签 / Target tab of the menu actions */
    tabItem: ITabItem
    /** 标签页最大数量 / Maximum number of tabs */
    max: number
  }>(),
  {
    left: 0,
    top: 0,
    contextMenu: () => [],
    restoreFocusElement: null
  }
)
const emit = defineEmits<{ close: [] }>()
const { t } = useI18n()
/** 菜单根元素，用于计算宽度做右边界溢出修正 */
const menuElementRef = ref<HTMLElement>()
/** 菜单定位坐标，onMounted 时根据右边界修正 left */
const menuPosition = reactive({ left: props.left, top: props.top })
const { closeTab, closeAllTabs, refreshTab, refreshAllTabs, openInNewWindow } = useTabActions()
const { removeLeftTabs, removeRightTabs, removeOtherTabs } = useTabPanel()

interface BuiltinMenuItem {
  key: string
  icon: string
  title: string
  disabled?: boolean
  action: () => void
}

const getIconClass = (name: string) =>
  `stack-tab__icon stack-tab__icon--${name} stack-tab__icon--mask`

/** 内置菜单项：集中声明顺序、图标、禁用条件与回调，模板只负责渲染。 */
const builtinMenuItems = computed<BuiltinMenuItem[]>(() => {
  const tab = props.tabItem
  const items: BuiltinMenuItem[] = [
    {
      key: 'reload',
      icon: getIconClass('reload'),
      title: t('VueStackTab.reload'),
      disabled: !tab.refreshable,
      action: () => refreshTab(tab.id)
    },
    {
      key: 'reloadAll',
      icon: getIconClass('reload-all'),
      title: t('VueStackTab.reloadAll'),
      action: () => refreshAllTabs()
    },
    {
      key: 'close',
      icon: getIconClass('close'),
      title: t('VueStackTab.close'),
      disabled: !tab.closable,
      action: () => closeTab(tab.id)
    },
    {
      key: 'closeLeft',
      icon: getIconClass('close-lefts'),
      title: t('VueStackTab.closeLeft'),
      disabled: props.index <= 0,
      action: () => removeLeftTabs(tab.id)
    },
    {
      key: 'closeRight',
      icon: getIconClass('close-rights'),
      title: t('VueStackTab.closeRight'),
      disabled: props.index >= props.max - 1,
      action: () => removeRightTabs(tab.id)
    },
    {
      key: 'closeOthers',
      icon: getIconClass('close-others'),
      title: t('VueStackTab.closeOthers'),
      action: () => removeOtherTabs(tab.id)
    },
    {
      key: 'closeAll',
      icon: getIconClass('close-all'),
      title: t('VueStackTab.closeAll'),
      action: () => closeAllTabs()
    }
  ]
  if (tab.iframe && tab.url) {
    items.push({
      key: 'openInNewWindow',
      icon: getIconClass('open'),
      title: t('VueStackTab.openInNewWindow'),
      action: () => openInNewWindow(tab.id)
    })
  }
  return items
})

/** 菜单挂载时计算一次 z-index；菜单打开期间层叠关系不会变化。 */
const menuZIndexValue = ref(0)

const focusActiveTabFallback = () => {
  const activeTab = document.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')
  activeTab?.focus()
}

const restoreFocusToTrigger = () => {
  if (props.restoreFocusElement && document.contains(props.restoreFocusElement)) {
    props.restoreFocusElement.focus()
    return
  }

  focusActiveTabFallback()
}

const closeMenu = () => {
  emit('close')
  void nextTick(restoreFocusToTrigger)
}

/** 菜单项点击：执行回调并关闭菜单 */
const handleMenuItemClick = (fn?: () => void) => {
  fn?.()
  closeMenu()
}

const getMenuButtons = (): HTMLButtonElement[] => {
  const root = menuElementRef.value
  if (!root) return []
  return Array.from(root.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')).filter(
    (button) => !button.disabled
  )
}

const focusMenuItem = (index: number) => {
  const buttons = getMenuButtons()
  if (buttons.length <= 0) return
  const safeIndex = (index + buttons.length) % buttons.length
  buttons[safeIndex]?.focus()
}

const getFocusedMenuItemIndex = (): number => {
  const buttons = getMenuButtons()
  return buttons.findIndex((button) => button === document.activeElement)
}

const handleMenuKeydown = (event: KeyboardEvent) => {
  if (event.key === 'Escape') {
    event.preventDefault()
    closeMenu()
    return
  }

  if (event.key === 'ArrowDown') {
    event.preventDefault()
    const focusedIndex = getFocusedMenuItemIndex()
    focusMenuItem(focusedIndex === -1 ? 0 : focusedIndex + 1)
    return
  }

  if (event.key === 'ArrowUp') {
    event.preventDefault()
    const focusedIndex = getFocusedMenuItemIndex()
    focusMenuItem(focusedIndex === -1 ? -1 : focusedIndex - 1)
    return
  }

  if (event.key === 'Home') {
    event.preventDefault()
    focusMenuItem(0)
    return
  }

  if (event.key === 'End') {
    event.preventDefault()
    focusMenuItem(getMenuButtons().length - 1)
  }
}

const getCustomMenuKey = (item: IContextMenu): string =>
  item.key ?? `${item.title}-${item.icon ?? ''}`

/** 挂载后计算 z-index 并修正右/下边界，避免菜单溢出视口 */
onMounted(() => {
  invalidateZIndexCache('.stack-tab,.stack-tab *')
  menuZIndexValue.value = getMaxZIndex('.stack-tab,.stack-tab *')

  const menuElement = menuElementRef.value
  const menuWidth = menuElement?.clientWidth ?? 0
  const menuHeight = menuElement?.clientHeight ?? 0
  if (menuPosition.left + menuWidth > window.innerWidth) {
    menuPosition.left = window.innerWidth - menuWidth - 5
  }
  if (menuPosition.top + menuHeight > window.innerHeight) {
    menuPosition.top = Math.max(0, window.innerHeight - menuHeight - 5)
  }
  focusMenuItem(0)
})
</script>

<style lang="scss" scoped>
@use '../../assets/style/common/var' as *;

.divider {
  position: relative;
  height: 1px;
  margin: 5px 0;
}

.div-transparent::before {
  position: absolute;
  top: 0;
  right: 0;
  left: 0;
  width: 100%;
  height: 1px;
  background-image: linear-gradient(to right, transparent, $stack-tab-divider, transparent);
  content: '';
}
</style>
