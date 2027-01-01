#!/usr/bin/env node
/**
 * 发布版本门禁：校验 GitHub Release tag 与 package.json version 是否满足稳定发布规则。
 *
 * 规则：
 * - prerelease（--prerelease 或 RELEASE_PRERELEASE=true）：跳过发布，退出码 0，should_publish=false；
 * - 稳定版本：tag 与 package.json version 都必须是严格的 X.Y.Z（不允许 -beta/-rc 等预发布后缀、
 *   build 元数据或前导零）；
 * - tag 允许可选的 v/V 前缀（v3.4.0 / V3.4.0 / 3.4.0），去掉前缀后必须与 package.json version 一致；
 * - 任何校验失败：打印原因并以退出码 1 结束，调用方（CI 的后续安装/构建/发布）不得继续。
 *
 * 用法：
 *   node scripts/verify-release-version.mjs --tag v3.4.0
 *   node scripts/verify-release-version.mjs --tag v3.4.0-beta.1 --prerelease
 *   node scripts/verify-release-version.mjs --tag v3.4.0 --package path/to/package.json
 *
 * 环境变量：
 *   RELEASE_TAG         未传 --tag 时使用的 Release tag（GitHub Actions 中由事件注入）
 *   RELEASE_PRERELEASE  'true' 表示 prerelease；'false' 或未设置表示稳定版本
 *   GITHUB_OUTPUT       存在时追加 should_publish / version 输出，供后续 job 读取
 */
import fs from 'node:fs'
import { join, resolve } from 'node:path'

/** 稳定 SemVer：X.Y.Z，禁止预发布后缀、build 元数据与前导零 */
const STABLE_SEMVER_RE = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/
/** Release tag：可选的 v/V 前缀 + 稳定 SemVer */
const RELEASE_TAG_RE = /^[vV]?(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/

const USAGE = `发布版本门禁：校验 Release tag 与 package.json version。

用法：
  node scripts/verify-release-version.mjs --tag <tag> [--prerelease] [--package <path>]

参数：
  --tag <tag>        GitHub Release tag（也可通过 RELEASE_TAG 环境变量提供）
  --prerelease       标记为 prerelease：跳过发布并以 0 退出（也可用 RELEASE_PRERELEASE=true）
  --package <path>   指定 package.json 路径（默认仓库根目录的 package.json）
  -h, --help         显示本帮助

退出码：
  0  校验通过（稳定版本允许发布），或 prerelease 跳过发布
  1  参数错误或版本校验失败`

class UsageError extends Error {}

function parseArgs(argv) {
  const options = { help: false, prerelease: false }
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]
    if (arg === '-h' || arg === '--help') {
      options.help = true
      continue
    }
    if (arg === '--prerelease') {
      options.prerelease = true
      continue
    }
    const match = /^--(tag|package)(?:=(.*))?$/.exec(arg)
    if (!match) throw new UsageError(`未知参数：${arg}`)
    let value = match[2]
    if (value === undefined) {
      index += 1
      value = argv[index]
      if (value === undefined || value.startsWith('--')) {
        throw new UsageError(`--${match[1]} 需要一个值`)
      }
    }
    if (value === '') throw new UsageError(`--${match[1]} 不能为空`)
    if (match[1] === 'tag') options.tag = value
    else options.packagePath = value
  }
  return options
}

function readPackageVersion(packagePath) {
  let raw
  try {
    raw = fs.readFileSync(packagePath, 'utf8')
  } catch (error) {
    throw new Error(`无法读取 ${packagePath}：${error.message}`, { cause: error })
  }
  let pkg
  try {
    pkg = JSON.parse(raw)
  } catch (error) {
    throw new Error(`${packagePath} 不是合法的 JSON：${error.message}`, { cause: error })
  }
  if (pkg === null || typeof pkg !== 'object' || Array.isArray(pkg)) {
    throw new Error(`${packagePath} 顶层必须是 JSON 对象`)
  }
  return pkg.version
}

function writeGithubOutputs(outputs) {
  const outputFile = process.env.GITHUB_OUTPUT
  if (!outputFile) return
  const lines = Object.entries(outputs).map(([key, value]) => `${key}=${value}`)
  fs.appendFileSync(outputFile, `${lines.join('\n')}\n`, 'utf8')
}

function main() {
  let options
  try {
    options = parseArgs(process.argv.slice(2))
  } catch (error) {
    if (!(error instanceof UsageError)) throw error
    console.error(`[fail] ${error.message}\n`)
    console.error(USAGE)
    return 1
  }
  if (options.help) {
    console.log(USAGE)
    return 0
  }

  const envPrerelease = process.env.RELEASE_PRERELEASE ?? ''
  if (envPrerelease !== '' && !/^(true|false)$/i.test(envPrerelease)) {
    console.error(`[fail] RELEASE_PRERELEASE 只能是 true 或 false，实际为：${envPrerelease}`)
    return 1
  }
  const isPrerelease = options.prerelease || /^true$/i.test(envPrerelease)
  if (isPrerelease) {
    console.log('[skip] GitHub Release 标记为 prerelease，跳过 npmjs 发布。')
    writeGithubOutputs({ should_publish: 'false' })
    return 0
  }

  const tag = options.tag ?? process.env.RELEASE_TAG ?? ''
  if (tag === '') {
    console.error('[fail] 缺少 Release tag：请通过 --tag <tag> 或 RELEASE_TAG 环境变量提供。')
    return 1
  }

  const packagePath = options.packagePath
    ? resolve(process.cwd(), options.packagePath)
    : join(import.meta.dirname, '..', 'package.json')

  let version
  try {
    version = readPackageVersion(packagePath)
  } catch (error) {
    console.error(`[fail] ${error.message}`)
    return 1
  }

  const errors = []
  const versionIsStable = typeof version === 'string' && STABLE_SEMVER_RE.test(version)
  if (!versionIsStable) {
    errors.push(
      `package.json version 必须是稳定 SemVer（X.Y.Z，禁止预发布后缀与 build 元数据），实际为：${JSON.stringify(version)}`
    )
  }

  const tagMatch = RELEASE_TAG_RE.exec(tag)
  if (!tagMatch) {
    errors.push(`Release tag 必须是稳定的 vX.Y.Z / VX.Y.Z / X.Y.Z，实际为：${tag}`)
  } else if (versionIsStable) {
    const tagVersion = `${tagMatch[1]}.${tagMatch[2]}.${tagMatch[3]}`
    if (tagVersion !== version) {
      errors.push(
        `Release tag 与 package.json version 不一致：tag = ${tag}（版本 ${tagVersion}），package.json version = ${version}`
      )
    }
  }

  if (errors.length > 0) {
    for (const error of errors) console.error(`[fail] ${error}`)
    return 1
  }

  console.log(
    `[ok] 版本校验通过：Release tag = ${tag}，package.json version = ${version}，允许发布。`
  )
  writeGithubOutputs({ should_publish: 'true', version })
  return 0
}

process.exitCode = main()
