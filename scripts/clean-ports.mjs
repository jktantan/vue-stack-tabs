#!/usr/bin/env node
/**
 * 清理本仓库开发服务器占用的固定端口（演示 18080 / 文档 18081）。
 *
 * 只终止命令行同时包含本仓库根路径与 vite/vitepress 的进程，避免误杀同一端口上
 * 的其它应用；无法取得命令行或不属于本仓库的占用者会跳过并给出提示。
 */
import { spawnSync } from 'node:child_process'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export const DEV_PORTS = [18080, 18081]
const root = resolve(import.meta.dirname, '..')

/** 从 netstat -ano 输出中提取监听指定端口的 PID（去重，忽略 PID 0）。 */
export function parseListeningPids(output, ports = DEV_PORTS) {
  const pids = new Set()
  for (const line of output.split(/\r?\n/)) {
    const columns = line.trim().split(/\s+/)
    if (columns.length < 5 || columns[0].toUpperCase() !== 'TCP') continue
    if (columns[3].toUpperCase() !== 'LISTENING') continue
    const localAddress = columns[1]
    const port = Number(localAddress.slice(localAddress.lastIndexOf(':') + 1))
    if (!ports.includes(port)) continue
    if (!/^\d+$/.test(columns[4])) continue
    const pid = Number(columns[4])
    if (pid > 0) pids.add(pid)
  }
  return [...pids]
}

/** 命令行是否属于本仓库的 vite/vitepress 进程。 */
export function isOwnedDevServer(commandLine, repoRoot = root) {
  if (typeof commandLine !== 'string' || !commandLine) return false
  const normalize = (value) => value.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase()
  const normalizedCommand = normalize(commandLine)
  const normalizedRoot = normalize(repoRoot)
  if (!normalizedRoot || !normalizedCommand.includes(normalizedRoot)) return false
  // 去掉仓库根路径再匹配，避免根目录名本身包含 vite 时误判。
  const invocation = normalizedCommand.replaceAll(normalizedRoot, '')
  return /(?:^|[/\s"'])(?:vite|vitepress)(?:\.m?js)?(?=[/\s"']|$)/.test(invocation)
}

function readWindowsListeningPids() {
  const result = spawnSync('netstat', ['-ano'], { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 })
  if (result.error || result.status !== 0) {
    throw new Error(`无法读取端口占用：${result.error?.message ?? result.stderr.trim()}`)
  }
  return parseListeningPids(result.stdout)
}

function readPosixListeningPids(ports) {
  const pids = new Set()
  for (const port of ports) {
    const result = spawnSync('lsof', ['-nP', `-iTCP:${port}`, '-sTCP:LISTEN', '-t'], {
      encoding: 'utf8'
    })
    if (result.error) throw new Error(`无法执行 lsof 检查端口 ${port}：${result.error.message}`)
    if (result.status !== 0 && !result.stdout.trim()) continue
    for (const line of result.stdout.trim().split(/\r?\n/)) {
      if (/^\d+$/.test(line)) pids.add(Number(line))
    }
  }
  return [...pids]
}

function readCommandLine(pid, platform) {
  if (platform === 'win32') {
    const result = spawnSync(
      'powershell.exe',
      [
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        `(Get-CimInstance Win32_Process -Filter "ProcessId = ${pid}").CommandLine`
      ],
      { encoding: 'utf8' }
    )
    return result.status === 0 ? result.stdout.trim() : ''
  }
  const result = spawnSync('ps', ['-p', String(pid), '-o', 'command='], { encoding: 'utf8' })
  return result.status === 0 ? result.stdout.trim() : ''
}

function terminate(pid, platform) {
  if (platform === 'win32') {
    const result = spawnSync('taskkill', ['/PID', String(pid), '/T', '/F'], { encoding: 'utf8' })
    if (result.status !== 0) {
      throw new Error(
        result.stderr.trim() || result.error?.message || `taskkill 退出码 ${result.status}`
      )
    }
    return
  }
  process.kill(pid, 'SIGTERM')
}

function main(platform = process.platform, repoRoot = root) {
  let pids
  try {
    pids = platform === 'win32' ? readWindowsListeningPids() : readPosixListeningPids(DEV_PORTS)
  } catch (error) {
    console.error(`端口清理失败：${error.message}`)
    process.exitCode = 1
    return
  }
  if (pids.length === 0) {
    console.log(`端口 ${DEV_PORTS.join('、')} 当前无监听进程，无需清理`)
    return
  }
  let failed = false
  for (const pid of pids) {
    const commandLine = readCommandLine(pid, platform)
    if (!isOwnedDevServer(commandLine, repoRoot)) {
      console.log(`跳过 PID ${pid}：占用者不是本仓库的 vite/vitepress 进程`)
      continue
    }
    try {
      terminate(pid, platform)
      console.log(`已终止本仓库开发服务器 PID ${pid}`)
    } catch (error) {
      failed = true
      console.error(`无法终止 PID ${pid}：${error.message}`)
    }
  }
  if (failed) process.exitCode = 1
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main()
}
