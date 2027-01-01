# 部署与发布说明

本文档说明两类自动化流程：

- **文档站部署（GitHub Pages）**：由 `.github/workflows/deploy-docs.yml` 在推送到 `main` 时自动构建并部署；
- **npmjs 发布（仅稳定 release）**：由 `.github/workflows/publish-npm.yml` 在 GitHub Release 以 `published` 事件发布时触发；prerelease 会自动跳过，详见文末「npmjs 发布」。

## GitHub Pages 部署（自动）

仓库内置了 workflow：`.github/workflows/deploy-docs.yml`。推送到 `main`（或在 Actions 页面手动触发 `workflow_dispatch`）后，它会：

1. 安装依赖（`pnpm install --frozen-lockfile`，基于已提交的 `pnpm-lock.yaml`）
2. 跑质量门禁：`pnpm run type-check`、`pnpm run test`（不通过则不部署）
3. 构建文档与演示应用：`pnpm run docs:build`
4. 上传 `docs/.vitepress/dist`，并用官方 Pages Actions 发布

**首次使用需要在仓库设置里启用一次**：

- Settings → Pages → **Source: GitHub Actions**

站点地址：`https://<owner>.github.io/vue-stack-tabs/`

### Base 路径

- 当前 `base`：`/vue-stack-tabs/`，对应项目站点 `https://username.github.io/vue-stack-tabs/`
- 若改用自定义域名或用户站点（`https://username.github.io/`），需要同步修改：
  - `docs/.vitepress/config.ts` 顶部的 `base` 常量
  - `vite.config.docs-demo.ts` 的 `DEMO_BASE`（也可用环境变量 `DOCS_DEMO_BASE` 覆盖）

### 构建产物

```bash
pnpm run docs:build
```

`docs/.vitepress/dist/` 中包含：

- 文档站点（根目录与 `/zh/`）
- 演示应用（`demo-app/`）

### 手动部署（备用）

不想用 Actions 时，也可以自行构建后按分支方式部署（此时 Pages 的 Source 要设为 "Deploy from a branch"）：

```bash
pnpm run docs:build

cd docs/.vitepress/dist
git init
git add -A
git commit -m 'deploy'
git push -f git@github.com:<owner>/vue-stack-tabs.git main:gh-pages
cd -
```

### 验证部署

- 文档首页：`https://username.github.io/vue-stack-tabs/`
- 中文文档：`https://username.github.io/vue-stack-tabs/zh/`
- 演示页（文档中内嵌的 iframe）：`https://username.github.io/vue-stack-tabs/demo.html`
- 演示应用（独立打开）：`https://username.github.io/vue-stack-tabs/demo-app/`

### 演示（Demo）工作原理

- **开发环境**：`pnpm run docs:dev` 会并行启动文档（18081）与演示应用（18080）；文档中的 `<DemoPreview />` 以 iframe 指向演示应用
- **生产环境**：`docs:build` 先构建文档，再把演示应用构建到 `docs/.vitepress/dist/demo-app/`，部署后 iframe 指向 `{base}demo-app/`

实现细节见 `docs/.vitepress/EMBEDDED_DEMO.md`。

## 本地预览

```bash
# 构建（含演示应用）
pnpm run docs:build

# 用 VitePress 自带预览（会正确处理 base 路径）
pnpm exec vitepress preview docs
```

也可以在 `docs/.vitepress/dist` 下起任意静态服务器，注意访问时要带上 base 路径（`http://localhost:8080/vue-stack-tabs/`）。

## 注意事项

1. **Base 路径必须匹配**：VitePress 的 `base`、演示应用的 `DEMO_BASE` 与部署地址三者要一致
2. **演示应用使用 hash 路由**：静态托管没有 history fallback，hash 能保证在 iframe 内刷新任意路径都可用（详见 `docs/.vitepress/EMBEDDED_DEMO.md`）
3. **依赖可重现性**：`pnpm-lock.yaml` 与 `pnpm-workspace.yaml`（其中 `allowBuilds` 是构建脚本白名单，CI 必需）都已纳入版本控制；CI 用 `pnpm install --frozen-lockfile` 并启用 setup-node 的 pnpm 缓存。改动依赖后请在本地 `pnpm install`，并把更新后的 lockfile 一并提交，否则 CI 会因 frozen 校验失败
4. **子路由功能**：演示中的子路由为试验性功能，已在文档中说明

## npmjs 发布（自动，仅稳定 release）

工作流：`.github/workflows/publish-npm.yml`（名称 `Publish to npmjs`）。它**只在 GitHub Release 以 `published` 事件发布时触发**，不监听 `push` / `pull_request`，也没有手动触发入口——普通提交、PR 合并、CI 通过都不会发布到 npmjs。

### 触发条件与版本门禁

工作流包含两个串行 job：

| job              | 显示名称               | 作用                                                                                         |
| ---------------- | ---------------------- | -------------------------------------------------------------------------------------------- |
| `verify_version` | Verify release version | 检出 Release 对应的 tag，运行 `node scripts/verify-release-version.mjs` 做版本门禁           |
| `publish`        | Publish to npmjs       | 仅在 `should_publish == 'true'` 时运行：安装依赖 → `pnpm run release:check` → `pnpm publish` |

版本门禁规则（`scripts/verify-release-version.mjs`）：

- **prerelease 跳过**：Release 勾选 “Set as a pre-release”（事件字段 `release.prerelease = true`）时，脚本打印 `[skip]` 并输出 `should_publish=false`，以退出码 0 结束；`publish` job 被直接跳过，不会安装依赖、构建或发布。
- **只允许稳定 SemVer**：`package.json` 的 `version` 与 Release tag 都必须是严格的 `X.Y.Z`（每个数字为 `0` 或不带前导零的正整数），禁止 `-beta.1`、`-rc.1` 等预发布后缀，也禁止 `+build` 元数据。例如 `3.5.0-beta.1`、`3.5.0+build.7`、`v3.5`、`v3.05.1` 都会校验失败。
- **tag 与 version 一致**：Release tag 允许可选前缀 `v` / `V`（兼容仓库现有的 `vX.Y.Z` 写法，`V3.4.1`、`3.4.1` 也合法），去掉前缀后必须与 `package.json` 的 `version` 完全一致。例如 tag `v3.4.1` 要求 `package.json` 为 `3.4.1`；tag `v3.4.2` 配 `3.4.1` 会失败。
- **校验失败即终止**：任意一项校验失败时，`verify_version` 以非零退出码失败，后续的依赖安装、构建、`release:check`、发布都不会执行。

发布 job 的权限与环境：

- **最小权限**：工作流默认 `permissions: contents: read`；只有 `publish` job 追加 `id-token: write`（`--provenance` 通过 GitHub OIDC 签名所需）。
- **检出锁定 Release tag**：两个 job 都使用 `ref: refs/tags/<release tag>` 检出 Release 对应的 tag，不跟随 `main` 的后续提交。
- **串行发布**：`concurrency` 固定分组 `publish-npm` 且 `cancel-in-progress: false`，同一时间只运行一个发布任务，后续发布排队等待，不会打断进行中的发布。
- **工具链与 CI 一致**：pnpm 12、Node 26、`pnpm install --frozen-lockfile`。

### 前置配置（首次使用）

1. **在 npmjs 创建发布令牌**
   - 登录 npmjs → 账号菜单 → Access Tokens → Generate New Token。
   - CI 推荐使用 **Automation** 类型令牌（无需交互式 OTP）；若使用 **Granular Access Token**，需选中 `vue-stack-tabs` 包并授予 **Read and write** 权限。新包首次发布时请使用 Automation 令牌（Granular 令牌只能选择已存在的包）。
   - 只授予发布 `vue-stack-tabs` 所需的最小范围；令牌只显示一次，生成后立即妥善保存。
2. **在 GitHub 配置仓库 Secret**
   - 仓库 → Settings → Secrets and variables → Actions → New repository secret。
   - Name 必须为 `NPM_TOKEN`，Value 为上一步的 npmjs 令牌。
   - 不要把令牌写入工作流、`.npmrc`、文档或任何提交内容；工作流仅在发布步骤通过 `NODE_AUTH_TOKEN: ${{ secrets.NPM_TOKEN }}` 注入。
3. **仓库与包信息**
   - 仓库需允许运行 GitHub Actions，并具备签发 OIDC 令牌的环境（npm provenance 面向公开仓库与公开包）。
   - `package.json` 的 `repository.url` 已指向本 GitHub 仓库，npmjs 用它校验 provenance 来源；仓库改名或迁移时需同步更新。
   - `publishConfig.access` 已为 `public`，工作流同时显式传入 `--access public`。

### 发布稳定版本（维护者步骤）

1. 更新 `package.json` 的 `version` 为稳定 SemVer（如 `3.5.0`），同步更新 `CHANGELOG.md`，提交并推送到 `main`，等待 CI 通过。
2. 在对应提交上创建并推送 tag（必须与 `package.json` 版本一致，可带 `v` / `V` 前缀）：

   ```bash
   git tag v3.5.0
   git push origin v3.5.0
   ```

3. 在 GitHub Releases 页面基于该 tag 创建 Release，填写标题与说明，**不要**勾选 “Set as a pre-release”，然后点击 **Publish release**（产生 `release: published` 事件）。
4. Actions 中的 `Publish to npmjs` 工作流自动运行：
   - `verify_version`：执行 `node scripts/verify-release-version.mjs` 校验 tag 与版本；
   - `publish`：`pnpm install --frozen-lockfile` → `pnpm run release:check`（ESLint、Stylelint、单测、类型检查、主项目构建、库构建、`dts:check`、tarball 打包验证）→ `pnpm publish`。
5. 实际发布命令（工作流最后一步）：

   ```bash
   pnpm publish --access public --provenance --registry https://registry.npmjs.org --ignore-scripts --no-git-checks
   ```

   - `--provenance`：生成并上传 npm provenance 来源证明（依赖 `id-token: write`），可在 npmjs 包页面查看；
   - `--ignore-scripts`：`package.json` 的 `prepublishOnly` 也会执行 `release:check`，工作流已显式执行过，用它避免同一套检查重复跑两遍；
   - `--no-git-checks`：发布在 tag 的 detached HEAD 上进行，跳过 pnpm 默认的分支/工作区检查（tag 与版本一致性已由门禁保证）；
   - `--registry https://registry.npmjs.org`：明确发布到 npmjs 官方源；`actions/setup-node` 的 `registry-url` 同时生成指向 npmjs 的 `.npmrc` 配置，令牌由 `NODE_AUTH_TOKEN` 提供。

6. 发布完成后到 npmjs 确认 `vue-stack-tabs@3.5.0` 已上线，版本号与 provenance 标识正确。

### prerelease 会怎样

在 GitHub Release 勾选 “Set as a pre-release” 时，`release: published` 事件仍会触发工作流，但 `verify_version` 会识别 `release.prerelease = true`，输出 `should_publish=false` 并正常退出；`publish` job 因 `if` 条件不满足被跳过，**不会安装依赖、构建或发布到 npmjs**。Actions 中表现为「verify_version 成功 + publish 跳过」，npmjs 上不会出现该版本。

即使误把带预发布后缀的版本发布为正式 Release（未勾选 pre-release），稳定 SemVer 校验也会失败并终止发布。需要正式发布时，请使用稳定版本号和未勾选 pre-release 的 Release。

### 本地验证版本门禁（不发布）

脚本可直接本地运行（默认读取仓库根目录 `package.json`，当前为 `3.4.1`）：

```bash
# 稳定版本且 tag 一致：通过（退出码 0）
node scripts/verify-release-version.mjs --tag v3.4.1
node scripts/verify-release-version.mjs --tag 3.4.1        # 无前缀
node scripts/verify-release-version.mjs --tag V3.4.1       # 大写前缀

# prerelease：跳过发布（退出码 0，输出 [skip]）
node scripts/verify-release-version.mjs --tag v3.5.0-beta.1 --prerelease
RELEASE_PRERELEASE=true RELEASE_TAG=v3.5.0-beta.1 node scripts/verify-release-version.mjs

# 失败场景（退出码 1）
node scripts/verify-release-version.mjs --tag v3.4.2       # tag 与 version 不一致
node scripts/verify-release-version.mjs --tag v3.4.1-beta.1 # tag 非稳定版本
node scripts/verify-release-version.mjs --tag release-3.4.1 # tag 不符合 vX.Y.Z
```

| 参数 / 环境变量                            | 说明                                                                                 |
| ------------------------------------------ | ------------------------------------------------------------------------------------ |
| `--tag <tag>` / `RELEASE_TAG`              | Release tag；本地用 `--tag`，Actions 中由事件注入 `RELEASE_TAG`                      |
| `--prerelease` / `RELEASE_PRERELEASE=true` | 标记为 prerelease，跳过发布并以 0 退出；`RELEASE_PRERELEASE` 只接受 `true` / `false` |
| `--package <path>`                         | 指定 `package.json` 路径（默认仓库根目录），便于本地验证其他版本                     |
| `GITHUB_OUTPUT`                            | 该环境变量存在时（Actions 自动提供），脚本追加 `should_publish` 与 `version` 输出    |
| `-h` / `--help`                            | 打印用法                                                                             |

### 失败排查

| 现象                                                                             | 原因与处理                                                                                                                                                          |
| -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `verify_version` 失败：`[fail] package.json version 必须是稳定 SemVer...`        | tag 对应提交里的 `package.json` 带了 `-beta` / `-rc` 后缀或 `+build` 元数据。改为 `X.Y.Z` 后重新提交、重新打 tag 并发布 Release。                                   |
| `verify_version` 失败：`[fail] Release tag 与 package.json version 不一致`       | tag 与 `package.json` 版本不一致（如 tag `v3.4.2` 对应 version `3.4.1`）。先修改版本并提交，再在同一个提交上打 tag；`v` / `V` 前缀可选。                            |
| `verify_version` 失败：`[fail] Release tag 必须是稳定的 vX.Y.Z / VX.Y.Z / X.Y.Z` | tag 带了额外前缀（如 `release-3.4.1`）、预发布后缀（如 `v3.5.0-beta.1`）或 build 元数据。改为 `vX.Y.Z` 等合法形式。                                                 |
| `verify_version` 失败：`[fail] 缺少 Release tag`                                 | 事件未提供 tag，或本地调用漏了 `--tag` / `RELEASE_TAG`。                                                                                                            |
| `publish` job 显示 skipped                                                       | Release 勾选了 “Set as a pre-release”，门禁输出 `should_publish=false`。这是 prerelease 的预期行为；需要正式发布时请改为稳定版本并发布非 prerelease 的 Release。    |
| 发布失败：`ENEEDAUTH` / `E401` / `E403`                                          | 仓库未配置 `NPM_TOKEN` Secret、Secret 名称不一致、令牌过期/被撤销，或令牌没有 `vue-stack-tabs` 的写权限。重新生成 npmjs 令牌并更新 Secret 后重跑。                  |
| 发布失败：`EOTP` / 要求一次性密码                                                | 使用了会触发 2FA OTP 的令牌。CI 请改用 Automation 令牌（或具备相应权限的 Granular 令牌）。                                                                          |
| 发布失败：`EPUBLISHCONFLICT` / 版本已存在                                        | npmjs 上已存在该版本且不可覆盖。提升版本号、更新 CHANGELOG、重新打 tag 并发布新 Release。                                                                           |
| provenance 相关失败（如 `E422` / OIDC 错误）                                     | 确认仓库为公开仓库、`publish` job 保留 `id-token: write`、`package.json` 的 `repository.url` 指向本 GitHub 仓库、发布命令保留 `--provenance`。                      |
| `release:check` 失败                                                             | 本地执行 `pnpm run release:check` 复现并修复；修复后提升版本重新发布（不要带着失败代码强推已发布 tag）。                                                            |
| `pnpm install --frozen-lockfile` 失败                                            | `pnpm-lock.yaml` 与 `package.json` 不同步。本地执行 `pnpm install` 并提交更新后的 lockfile，再发布新版本。                                                          |
| 工作流一直排队 / 没有开始                                                        | `concurrency.group: publish-npm` 且 `cancel-in-progress: false`：同一时间只跑一个发布，新的发布排队等待，不取消进行中的发布。若前一个发布卡住，先确认其状态再处理。 |
| 重跑发布 job                                                                     | 重跑前先在 npmjs 确认该版本是否已发布成功：已存在时重跑会因版本冲突失败；确实未发布时可在 Actions 中 Re-run failed jobs（版本门禁会重新校验）。                     |
