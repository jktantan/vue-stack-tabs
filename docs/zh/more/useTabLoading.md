# useTabLoading

控制**当前页签**的页面级加载遮罩。

```typescript
import { useTabLoading } from 'vue-stack-tabs'

const { openTabLoading, closeTabLoading } = useTabLoading()
```

::: warning
请在由 `<VueStackTabs>` 渲染的页面组件中调用。该 Hook 通过库在缓存包装层提供的页面上下文定位所属页签；如果在页签外调用（例如承载标签栏的布局组件里），就没有目标页签，遮罩不会出现。
:::

遮罩按页签渲染：只覆盖当前页签的页面，其它页签仍可交互，标签栏也不受影响。每个 Hook 实例会为自己的 `openTabLoading()` / `closeTabLoading()` 配对计数，同一页签内的多个并发调用互不干扰：一个请求结束不会提前撤掉其它请求的遮罩。组件卸载时会关闭该实例尚未配对完的加载状态。

## 与导航加载态的区别

`useTabLoading()` 控制的是**页面已经挂载后**的异步操作（请求、提交等）遮罩，需要业务主动调用。
而 `openTab()` 或路由导航在目标页面 chunk 尚未加载时显示的是**导航级占位**：由 `<VueStackTabs>` 的 `pageLoading` 属性控制，可用 [`#pageLoading` 插槽](../advance/slot.md)替换，不需要页面实例存在。两者互不覆盖，可以同时使用。

## openTabLoading

显示当前页签的加载遮罩。每次调用为当前 Hook 实例增加一个待完成计数；前一次未关闭时重复调用会保持遮罩显示。

**调用：** `openTabLoading()`

## closeTabLoading

关闭当前 Hook 实例的一个待完成调用；当该实例的计数归零时才隐藏遮罩。没有配对 `openTabLoading()` 的多余调用会被忽略。

**调用：** `closeTabLoading()`

## 示例

```vue:line-numbers
<script setup lang="ts">
import { useTabLoading } from 'vue-stack-tabs'

const { openTabLoading, closeTabLoading } = useTabLoading()

const reload = async () => {
  openTabLoading()
  try {
    await fetch('/api/report')
  } finally {
    // 请求结束（包括失败）立即关闭
    closeTabLoading()
  }
}
</script>

<template>
  <button type="button" @click="reload">重新加载数据</button>
</template>
```

遮罩显示期间页面仍保留缓存状态，只有当前页签被遮挡。

可以到[在线演示](../demo.md)里点控制台的「打开 Loading 演示」，触发一次模拟请求看效果。

## API

| 方法                | 说明                                   |
| ------------------- | -------------------------------------- |
| `openTabLoading()`  | 为当前页签的加载遮罩增加一个待完成任务 |
| `closeTabLoading()` | 结束一个待完成任务，全部结束后隐藏遮罩 |
