#!/usr/bin/env node
/**
 * 打包前验证：单元测试 + Vue 主项目构建（源码）
 */
import { runCommand } from './run-command.mjs'

async function main() {
  console.log('[1/2] 单元测试...')
  await runCommand('pnpm', ['run', 'test'])

  console.log('\n[2/2] Vue 主项目构建（使用源码 @/lib）...')
  await runCommand('pnpm', ['run', 'build'])
  console.log('Vue 主项目构建成功')

  console.log('\n全部通过：打包前 Vue 全覆盖验证完成')
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
