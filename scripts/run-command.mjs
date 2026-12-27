/**
 * 统一的子进程执行 helper，供构建/打包验证脚本复用。
 *
 * - 不把命令拼成字符串再交给 shell：参数按数组传入，避免空格/引号被改写；
 * - 仅 pnpm 在 Windows 上需要 shell（pnpm.cmd 不是可执行映像）；
 * - capture 为 true 时返回 stdout，其余情况继承 stdio。
 */
import { spawn } from 'node:child_process'

export function runCommand(bin, args, { cwd = process.cwd(), env = {}, capture = false } = {}) {
  return new Promise((resolve, reject) => {
    const useShell = process.platform === 'win32' && bin === 'pnpm'
    const child = spawn(bin, args, {
      cwd,
      env: { ...process.env, ...env },
      stdio: capture ? ['ignore', 'pipe', 'inherit'] : 'inherit',
      shell: useShell
    })
    let stdout = ''
    if (capture) {
      child.stdout.on('data', (chunk) => {
        stdout += chunk
      })
    }
    child.on('error', reject)
    child.on('close', (code) => {
      if (code === 0) {
        resolve(capture ? stdout : undefined)
      } else {
        reject(new Error(`${bin} ${args.join(' ')} failed with exit code ${code}`))
      }
    })
  })
}
