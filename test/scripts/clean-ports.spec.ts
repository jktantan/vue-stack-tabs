import { describe, expect, it } from 'vitest'
// @ts-expect-error -- scripts/clean-ports.mjs 是无独立类型声明的 Node ESM 脚本
import { DEV_PORTS, isOwnedDevServer, parseListeningPids } from '../../scripts/clean-ports.mjs'

describe('clean-ports helpers', () => {
  it('只提取目标端口上处于 LISTENING 状态的 TCP PID', () => {
    const output = [
      '  Proto  Local Address          Foreign Address        State           PID',
      '  TCP    0.0.0.0:18080          0.0.0.0:0              LISTENING       4321',
      '  TCP    [::]:18080             [::]:0                 LISTENING       4321',
      '  TCP    127.0.0.1:18081        0.0.0.0:0              LISTENING       8765',
      '  TCP    127.0.0.1:180800       0.0.0.0:0              LISTENING       9999',
      '  TCP    127.0.0.1:5173         0.0.0.0:0              LISTENING       1111',
      '  TCP    127.0.0.1:18080        127.0.0.1:50000        ESTABLISHED     2222',
      '  TCP    0.0.0.0:18080          0.0.0.0:0              LISTENING       0',
      '  UDP    0.0.0.0:18080          *:*                                    3333'
    ].join('\r\n')

    expect(parseListeningPids(output)).toEqual([4321, 8765])
    expect(DEV_PORTS).toEqual([18080, 18081])
  })

  it('只把本仓库命令行启动的 vite/vitepress 视为可终止进程', () => {
    const root = 'F:/workspace/github/vue-stack-tabs'
    expect(
      isOwnedDevServer(
        '"node.exe" F:\\workspace\\github\\vue-stack-tabs\\node_modules\\vite\\bin\\vite.js --config vite.config.docs-demo.ts',
        root
      )
    ).toBe(true)
    expect(
      isOwnedDevServer(
        'node F:/workspace/github/vue-stack-tabs/node_modules/.bin/vitepress dev docs',
        root
      )
    ).toBe(true)
    expect(
      isOwnedDevServer('node F:/workspace/other-app/node_modules/vite/bin/vite.js', root)
    ).toBe(false)
    expect(
      isOwnedDevServer('node F:/workspace/github/vue-stack-tabs/scripts/clean-ports.mjs', root)
    ).toBe(false)
    expect(isOwnedDevServer('', root)).toBe(false)
  })
})
