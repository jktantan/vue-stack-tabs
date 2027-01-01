# Changelog

## 3.4.1 (2027-01-01)

### 修复

- 修复导航与缓存边界问题，清理冗余配置。
- 完善加载状态与缓存边界处理，收拢重复逻辑，并同步相关文档。

### 构建与发布

- 新增 GitHub Release 自动发布 npmjs 的工作流：仅在非 prerelease 的正式 Release 发布时触发，版本必须为稳定 SemVer 且 Release tag 与 `package.json` 版本一致；发布前执行 `release:check`，并启用 provenance。
- 新增 `scripts/verify-release-version.mjs` 版本门禁脚本，并在 `docs/DEPLOY.md` 补充 npmjs 发布配置、操作步骤与排障说明。

## 3.4.0 (2026-11-25)

### 新增

- 新增 `pageResolver` 属性与 `StackTabsPageResolver` 类型：按当前路由决定页签内实际渲染的页面。返回组件或 VNode 时只替换渲染内容，路由、URL、页签与页面栈都保持不变；返回 `null` / `undefined`（未配置）时使用路由匹配页面，行为与旧版本一致。适合权限拒绝（403）、维护页等「地址要保留、内容要替换」的场景。
- 文档：`docs/more/properties.md` 与 `docs/zh/more/properties.md` 的 Props 表补充 `pageResolver`。

## 3.3.4 (2026-11-22)

### 修复

- 修复浏览器缩放下 inactive 页签底边可能不绘制的问题：移除导航容器与页签项上的 `content-visibility: auto`，保留原有边框颜色与 active 底边规则；header 分隔线使用 inset box-shadow，不占用 40px 布局高度。

## 3.3.3 (2026-11-17)

### 修复

- 发布的 `dist` 声明文件改用带 `.js` 扩展名的相对导入，修复 `moduleResolution: node16` / `nodenext` 的消费者项目里类型整体失效的问题：`skipLibCheck: true` 时 `export *` 解析失败导致导出类型缺失（TS2614）、具名导入静默退化为 `any`；`skipLibCheck: false` 时报 TS2834。同时修复组件 slot 类型中 `import(".")` 自引用在 nodenext 下的 TS2307。

### 构建

- 新增 `scripts/fix-dts-extensions.mjs`：用 TypeScript 编译器 API 只改写声明文件里的模块说明符，在 `lib:build` 末尾执行且幂等；`pnpm dts:check` 只校验不写入，并纳入 `release:check`。
- tarball 验证新增 NodeNext + `skipLibCheck: false` 的消费端类型编译，入口断言由「不允许扩展名」反转为「必须带 `.js`」。

## 3.3.1 (2026-11-05)

### 修复

- 页签栏左右留白从滚动区外层移到滚动容器，滚动内容与滚动区边缘保持间距；自绘滚动条轨道恢复铺满滚动区，避免滑块与轨道错位。

### 构建

- `npm publish` 通过 `prepublishOnly` 自动执行 `release:check`：ESLint / Stylelint、测试与类型检查、库构建和 tarball 验证。
- 打包校验改用相对文件名调用 `tar`，兼容 Windows 自带的 bsdtar，不再依赖 GNU tar 的 `--force-local`。

## 3.3.0 (2026-11-05)

### 新增

- 新增 `#background` 插槽与 `background` 属性：容器背景除 CSS 颜色、渐变、图片外，也可传入 WebGL、Canvas 等背景组件；背景层铺满容器，位于容器背景之上、页签头与内容之下。
- 新增 `--stack-tab-background`（默认跟随 `--stack-tab-surface`）与 `--stack-tab-header-background`（默认 `transparent`）。
- 新增 `--stack-tab-header-button-bg`（默认跟随 `--stack-tab-surface`），页签头按钮可设为 `transparent` 透出背景层。
- 新增页签背景变量 `--stack-tab-tab-active-bg` / `--stack-tab-tab-inactive-bg`，默认分别跟随 `--stack-tab-surface` / `--stack-tab-surface-muted`。
- 新增页签头按钮变量 `--stack-tab-button-border`、`--stack-tab-button-border-radius`、`--stack-tab-button-hover-bg`。
- 新增 `--stack-tab-scroll-padding`，控制页签栏滚动区域左右内边距，默认 `8px`。

### 样式调整

- 页签头图标按钮默认带边框，悬停时叠加主色半透明背景。
- 页签栏滚动区域左右默认留白 `8px`。

### 兼容

- 覆盖 `--stack-tab-surface` / `--stack-tab-surface-muted` 仍会联动页签与容器背景；如需还原旧观感，可设置 `--stack-tab-scroll-padding: 0`、`--stack-tab-button-border: none`、`--stack-tab-button-hover-bg: transparent`。

## 3.2.1 (2026-11-03)

### 修复

- 路由组件已加载过（chunk 命中缓存）的导航不再显示 loading：切回缓存页、重复进入已访问页面只做页面转场。

## 3.2.0 (2026-11-03)

### 新增

- `openTab()` 采用「占位页签 + 加载态」：在 `router.push` 之前先同步创建占位页签（`pending`）。慢网下点击菜单/链接后页签立即出现，内容区显示内置 loading；导航完成后自动补入页面栈并撤掉 loading，导航失败则移除占位并恢复原激活标签。
- `<VueStackTabs>` 注册全局路由守卫，把「导航开始 → 导航结束」映射到目标标签的 `pending`：标签内前进/后退、浏览器前进/后退同样会显示 loading。首屏导航发生在组件挂载前，由宿主的 SPA loading 模板负责。
- 新增 `#pageLoading` 插槽（作用域 `{ tab }`），可替换占位页签的加载 UI；不传时使用库内置 `PageLoading`。
- 新增 `pageLoading` prop（默认 `true`）：可关闭导航加载态。关闭后不显示 loading 遮罩，也不会隐藏旧页面，适合内网等页面 chunk 加载很快的场景。
- `PageLoading` 新增受控 `visible` prop，可在没有页面实例的场景（如占位页签）直接显示加载遮罩。
- `ITabBase` 新增 `pending?: boolean`，业务可据此判断「页签已出现、页面尚未就绪」。

### 兼容与边界

- 占位标签不写入 sessionStorage，刷新后不会恢复出空页签；历史 session 中残留的 `pending` 会在恢复时清理。
- `removeTab` 的 `closable` 语义不变；新增内部 `removeTabForce()` 仅用于回滚占位标签。
- `openTab()` 的 Promise 语义不变：仍然在导航完成后 resolve / reject。
- `pending` 在视图对象上是 getter，切换状态不会重建 `tabs` 数组（保持标签内导航的渲染性能）。
- 占位 loading 期间页面宿主淡出、loading 遮罩使用不透明背景并淡入；loading 会持续到目标页面真正挂载（`onComponentLoaded`）后再淡出，避免导航完成到页面入场之间旧页面回闪。页面实例仍保持挂载，输入内容与滚动状态不会丢失。
- 导航失败（`onError` / `useTabRouter` 的 forward/backward 异常）会兜底清除 `pending`，不会留下一直转圈的 loading。

## 3.1.1 (2026-11-02)

### 修复

- `TabHeaderButton` 使用 `#icon` 插槽时，图标容器只有尺寸、没有居中和颜色反馈：`.stack-tab__button` 现在使用 flex 居中，按钮默认色对齐 mask 图标（`--stack-tab-mask`），hover / active 分别使用 `--stack-tab-accent` / `--stack-tab-accent-active`；反馈规则用 `:where()` 归零特异性，宿主用普通类即可覆盖。
- Nuxt 模块现在同时注册 `<TabHeaderButton>` 全局组件，`leftButton` / `rightButton` 插槽内无需再显式 import。

## 3.1.0 (2026-10-29)

### 新增

- `scrollShadow` 支持分侧配置：除 `boolean` 外可传 `{ top?: boolean; bottom?: boolean }`，单独关闭顶部或底部阴影；未声明的一侧保持启用。
- `useTabScrollShadow().setEnabled()` 同步支持 `boolean | { top?, bottom? }`，并新增只读 `enabledSides` 读取解析后的两侧开关，便于业务精确判断。
- 导出 `TabScrollShadowConfig`、`TabScrollShadowSides` 类型。

## 3.0.2 (2026-10-28)

### 修复

- `pageScroll="native"` 时切换标签再切回，内容区 wrapper（`stack-tab__cache-page-wrapper`）的滚动位置会丢失：页面激活时会重新注册主滚动容器，而注册逻辑之前会无条件把位置重置为 `0`，覆盖掉滚动过程中记录的位置。现在重复注册只补齐缺失项，不再清空已保存的位置；同时补充了对应的回归测试。

## 3.0.1 (2026-10-27)

### 修复

- Nuxt 模块自动注册的 `<VueStackTabs>` 在 WebStorm / JetBrains 中仍然无法跳转、props 无提示：入口声明 `vue-stack-tabs.es.d.ts` 只 re-export `index.d.ts`，而 `index.d.ts` 的 `VueStackTabs` 来自 `.vue.d.ts`，IDE 无法沿「re-export → `.vue.d.ts`」解析组件声明。构建时现在把入口引用的组件声明复制为普通 `.d.ts`，并让入口显式导出 `VueStackTabs`，类型链不再依赖 `.vue` 扩展名；运行时产物不变。

## 3.0.0 (2026-10-27)

### 破坏性变更

- `globalScroll` / `scrollContainer` 合并为 `pageScroll: 'native' | 'none' | Component`，默认 `'none'`：
  - `'native'`：库内 wrapper 使用原生滚动；
  - `'none'`：库不接管滚动，由页面自己处理；
  - `Component`：传入自定义滚动组件接管滚动。
- 新增 `useTabPageScroll()`：`pageScroll="none"` 时页面可把真实滚动元素或 `StackTabsScrollAdapter` 注册给库；页面内滚动源优先于 `pageScroll` 策略。
- `pageScroll="none"` 且未注册滚动源时，库不再监听 wrapper，阴影状态保持 `none`。

## 2.7.0 (2026-10-27)

### 新增

- `<VueStackTabs>` 新增 `scrollShadow` 属性，默认 `true`；传 `false` 可关闭内容区上下阴影。
- 新增 `useTabScrollShadow()`，页面内任意组件（包括包在 page 内容外的布局组件）都可以：
  - 通过 `state` / `getState()` / `onStateChange()` 读取当前应该显示哪一侧的阴影：`none`、`top`、`bottom`、`both`；
  - 通过 `setEnabled(false)` / `reset()` 手动关闭或恢复库渲染的阴影。
- 关闭阴影渲染后，`state` 仍会按滚动位置持续更新，便于业务自绘滚动条或阴影。
- 导出 `TabScrollShadowController`、`TabScrollShadowState` 类型。

### 文档

- 三份 README 与中英文滚动文档补充 `scrollShadow`、`useTabScrollShadow` 和 `state` 四态说明。
- 主演示与 VitePress 演示新增「阴影状态」页面，验证外层组件读取和控制阴影。

### 工程

- `useScrollShadow` 新增 `state` 输出与 `enabled` 开关，并补充单元测试。

## 2.6.3 (2026-10-26)

### 工程

- 接入 Stylelint（`stylelint-config-standard-scss` + `stylelint-config-recommended-vue`），新增 `lint:style` / `lint:style:check` 脚本与 CI 检查；统一现有 CSS / SCSS / Vue 样式写法（现代颜色与媒体查询语法、BEM 命名、属性简写与分组空行等），并删除无用的空 `<style scoped>` 块。
- VS Code 推荐插件新增 `stylelint.vscode-stylelint`；`AGENTS.md` / `CONTRIBUTING.md` 同步验证流程。

## 2.6.2 (2026-10-24)

### 修复

- 最大化时内容区底部的滚动阴影被裁剪：`stack-tab--maximum` 原先用 `100vw / 100vh` 拉伸，这两个单位包含宿主滚动条的占位，宿主页面有竖向滚动条时会撑出水平滚动条并把内容区底部挤出视口。现在改为由 `inset: 0` 拉伸（`width / height: auto`），最大化后正好贴合可视区域。
- 内容区底部滚动阴影离底边保留 2px 空隙（`shadow-inset-bottom` / `-vertical`），避免最大化时阴影紧贴视口下边缘、看起来像被裁掉。
- Nuxt 模块自动注册的全局组件 `<VueStackTabs>` 在宿主中丢失类型：Nuxt 根据 `addComponent({ filePath })` 生成的类型引用指向 `dist/vue-stack-tabs.es`，但发布产物缺少同名声明文件，导致 props 无提示、无法跳转（宿主 `skipLibCheck: true` 会掩盖 TS2307）。构建时现在生成 `dist/vue-stack-tabs.es.d.ts` 并转发 `index.d.ts`，`exports` 同步开放该入口，宿主无需再写 `declare module` 桥接。

### 工程

- `verify-packaged.mjs` 新增宿主侧类型 smoke（Nuxt 风格相对路径 + 包 specifier，校验 props 解析与未知 prop 报错），并兼容 Windows 下的 `pnpm` 与 GNU tar 调用。
- devDependencies 补丁升级（Vue 3.5.44、Vite 8.3.5、Vitest 4.1.12、ESLint 10.13.0 等）。

## 2.6.1 (2026-10-24)

### 修复

- 页签切换（尤其是普通页签 → iframe 页签 → 切回）后内容区滚动位置回到顶部：keep-alive 停用会先把页面 DOM 移入隐藏容器，`onDeactivated` 读取到的 `scrollTop` 已归零。现在在滚动过程中实时记录主滚动容器的位置，停用时不再用归零值覆盖记录值。

## 2.6.0 (2026-10-24)

### 新增

- `<VueStackTabs>` 新增可选属性 `scrollContainer`：允许宿主用自己的滚动组件（如 Element Plus `ElScrollbar`）承载每个页签内容区的滚动。组件只需渲染默认插槽并 expose `scrollElement`，或实现 `StackTabsScrollAdapter` 的可选方法（`getPosition` / `setPosition` / `getMetrics` / `onScroll`）。
- 导出 `StackTabsScrollAdapter`、`StackTabsScrollElementInstance`、`StackTabsScrollMetrics`、`StackTabsScrollPosition` 类型。
- 自定义滚动容器下，滚动位置记忆与上下滚动阴影改为作用于真实滚动元素；每个页签仍保持独立滚动位置。
- 支持运行时切换 `scrollContainer`：只重新解析适配器并重新同步阴影/位置，不重建 keep-alive 缓存页。

### 行为变更

- 传入 `scrollContainer` 时缓存页 wrapper 恒为 `overflow: hidden`，`globalScroll` 只对默认路径生效。
- 未传 `scrollContainer` 时行为与 2.5.1 完全一致。

### 文档

- 中英文滚动文档新增「自定义滚动容器」章节，属性表新增 `scrollContainer`。

## 2.5.1 (2026-10-24)

### 修复

- 主题变量选择器改用 `:where()` 归零特异性：宿主普通 `:root` 覆盖即可同时压过浅色默认值与深色值，不再需要 `:root:root`；尺寸预设同样可被普通 `:root` 覆盖。

## 2.5.0 (2026-10-24)

### 新增

- `--stack-tab-loading-accent` 改为由主色派生，loading 圆环会跟随 `--stack-tab-accent` 换色。
- 新增页签头高度、右键菜单项高度/内边距令牌，以及 `data-stack-tab-size="small|normal|large"` 三档尺寸预设。
- 在线演示新增「尺寸」控制，可切换小/正常/大，并持久化选择。

### 修复

- 深色下右键菜单 hover 对比度不足：改用按下态主色作背景、浅色文字/图标，避免“亮底深字”看不清。

## 2.4.0 (2026-10-24)

### 新增

- 主题化：界面颜色与阴影抽为 `--stack-tab-*` CSS 变量，浅色默认值与旧版一致；内置深色主题，支持 `html.dark`、`html[data-theme="dark"]` 与局部 `[data-theme="dark"]`。
- 在线演示新增「外观」控制，可切换浅色/深色与蓝/绿/紫主色，并持久化选择。
- `useTabRouter()` 返回 `tabId` / `pageId`，可用于定位当前标签与缓存页；`pageId` 可配合 `getWrapper({ pageId })` 使用。

### 修复

- 深色主题下页签、菜单与内容区滚动阴影不可见：深色改用描边 + 主色光晕 + 顶部高光表达层次，inset 阴影加宽并统一由 `--stack-tab-shadow-color` 控制。
- 页面上下文（`tabId` / `pageId`）改为在缓存包装组件中 `provide`、页面 Hook 通过 `inject` 读取，不再作为 attrs 注入页面组件。多根节点（Fragment）页面不再出现 `Extraneous non-props attributes (tId, pId)` 警告，单根节点页面也不会再把内部 ID 透传到 DOM。

### 行为变更

- 页面组件不再通过 `attrs.tId` / `attrs.pId` 获得内部 ID；请使用 `useTabRouter().tabId` / `useTabRouter().pageId`。手动传入的 attrs / props 仍作为兼容回退读取。

### 工程

- `docs:dev` 端口调整为文档 `18081`、演示 `18080`，避开 Windows Hyper-V/WinNAT 的保留端口段。

## 2.3.0 (2026-10-22)

### 新增

- `default-tabs` / `home-tab` 支持 `iframe: true`：按 `iframePath + __src` 承载，并自动推断 `iframeRefreshMode`。
- `pageTransition` / `pageTransitionBack` / `iframeLoadTimeout` 支持运行时动态更新。
- `openTab(tab, true)` 在目标地址与当前地址相同时返回成功（由 refreshKey 触发页面重建）。

### 性能

- 页面栈写入（`appendPage` / `popPages` / `replacePages` / `clearPages` / `consumeBackParams`）不再重建 `tabs` 数组；标签内导航不再触发整个标签栏重算。
- `PageStackView.at/size/isEmpty` 直接按页面 id 读取，不再构造整条页面数组。
- `PageLoading` 只在显示时计算 z-index；iframe `refreshKeys` 去掉 `deep` watch。
- query 比较改为逐键比较；`__tab` 解码增加单条缓存；`active()` 复用栈顶 `__tab`。

### 修复

- 多根节点（Fragment）页面刷新后内容空白：刷新动画改为在缓存 wrapper（真实元素）上执行离场/入场，保留动画且不额外包裹页面 DOM。
- 刷新动画期间不再隐藏 overflow，长页面刷新时 `clientWidth` 与 `scrollTop` 保持稳定。
- 滚动阴影类改挂到不参与 transform 的 keep-alive panel，避免 `::after` 包含块变化导致顶部阴影错位/消失；同时修复新标签页阴影不生效。
- Nuxt 插件 external 化 Vue / vue-i18n-lite（产物约 50 KB → 0.5 KB），修正 `addComponent.filePath` 指向真实入口；插件在 app 注入上下文中获取 i18n 实例。
- `isSameQueryIgnoringReserved` 修正 key 集合比较误判；`renew` 同地址导航不再 reject；`default-tabs` 的 iframe 标签不再渲染 `about:blank`。
- `updatePageState` 的 `router.replace` 增加异常捕获；`TabHeader` 生产环境告警增加守卫。

### 行为变更

- `tabs` 数组身份不再随页面入栈/出栈变化；需要监听页面栈时请读取 `tab.pages` 或 store API。
- `isSameQueryIgnoringReserved` 对 key 集合的判定更严格：不同 key 不再因为值都为空而被判为相等。

### 废弃

- `DragData` / `ScrollEvents` 标记为 `@deprecated`，仅为兼容 2.x 类型导出保留，将在下一个大版本移除。

### 工程

- 新增 CI（`type-check` / `test` / `lint` / `format` / `lib:build` / `verify-packaged`）。
- 清理未使用的内部导出与运行时状态；session 写入按内容去重。
