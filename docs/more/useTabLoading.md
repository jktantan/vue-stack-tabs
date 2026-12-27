# useTabLoading

Controls the page-level loading overlay of the **current tab**.

```typescript
import { useTabLoading } from 'vue-stack-tabs'

const { openTabLoading, closeTabLoading } = useTabLoading()
```

::: warning
Call it inside a page component rendered by `<VueStackTabs>`. The hook resolves the owning tab from the page context provided by the library's cache wrapper; called outside a tab page — for example in the layout that hosts the tabs — there is no target, and the overlay never appears.
:::

The overlay is rendered per tab: it covers the current tab's page only, other tabs stay interactive, and the tab bar keeps working. Each hook instance counts its own open/close pairs, and concurrent callers on the same tab are isolated from one another, so closing one request does not hide the overlay while another is still pending. Unmounting a component clears any loading state it left open.

## Difference from navigation loading

`useTabLoading()` covers asynchronous work **after the page is mounted** (requests, submissions) and must be driven by your code.
When `openTab()` or a route navigation is still loading the target page chunk, `<VueStackTabs>` shows a **navigation-level pending state** controlled by the `pageLoading` prop and replaceable through the [`#pageLoading` slot](../advance/slot.md); no page instance is required. The two do not override each other and can be used together.

## openTabLoading

Show the overlay above the current tab's page. Every call increments the current hook instance's pending count; a second call before the first is closed keeps the overlay visible.

**Call:** `openTabLoading()`

## closeTabLoading

Close one pending call on the current hook instance and hide the overlay once that instance's count reaches zero. Extra calls without a matching `openTabLoading()` are ignored.

**Call:** `closeTabLoading()`

## Example

```vue:line-numbers
<script setup lang="ts">
import { useTabLoading } from 'vue-stack-tabs'

const { openTabLoading, closeTabLoading } = useTabLoading()

const reload = async () => {
  openTabLoading()
  try {
    await fetch('/api/report')
  } finally {
    // Close it as soon as the request settles, including on failure
    closeTabLoading()
  }
}
</script>

<template>
  <button type="button" @click="reload">Reload data</button>
</template>
```

The page keeps its cached state while the overlay is visible; only the current tab is masked.

See the [live demo](../demo.md): open _Open the loading demo_ from the console and simulate a request.

## API

| Method              | Description                                               |
| ------------------- | --------------------------------------------------------- |
| `openTabLoading()`  | Add one pending loading task to the current tab's overlay |
| `closeTabLoading()` | Close one pending task; hide the overlay when none remain |
