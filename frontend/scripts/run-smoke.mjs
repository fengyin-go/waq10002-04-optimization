// 无头 Chromium 运行 smoke.html，解析 DOM 中的断言结果。
// 用法：node scripts/run-smoke.mjs
import { spawn } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const chrome = process.env.CHROME_BIN ?? 'chromium'
const url = process.env.SMOKE_URL ?? 'http://127.0.0.1:5173/smoke.html'
const profile = await mkdtemp(join(tmpdir(), 'patrol-smoke-'))

const child = spawn(
  chrome,
  [
    '--headless=new',
    '--no-sandbox',
    '--disable-gpu',
    '--disable-dev-shm-usage',
    '--no-first-run',
    '--no-default-browser-check',
    `--user-data-dir=${profile}`,
    '--virtual-time-budget=10000',
    '--run-all-compositor-stages-before-draw',
    '--dump-dom',
    url,
  ],
  { stdio: ['ignore', 'pipe', 'pipe'] },
)

let dom = ''
let err = ''
child.stdout.on('data', (chunk) => {
  dom += chunk.toString()
})
child.stderr.on('data', (chunk) => {
  err += chunk.toString()
})
const code = await new Promise((resolve) => child.on('close', resolve))
await rm(profile, { recursive: true, force: true })

if (code !== 0) {
  console.error('chromium 退出码', code)
  console.error(err.split('\n').slice(0, 30).join('\n'))
  process.exit(1)
}

const outMatch = dom.match(/<pre[^>]*data-testid="smoke-out"[^>]*>([\s\S]*?)<\/pre>/)
if (!outMatch) {
  console.error('未找到冒烟输出，DOM 片段：')
  console.error(dom.slice(0, 3000))
  process.exit(1)
}
const results = JSON.parse(outMatch[1].replaceAll('&quot;', '"').replaceAll('&amp;', '&').replaceAll('&lt;', '<').replaceAll('&gt;', '>'))
let failed = 0
for (const item of results) {
  console.log(`${item.ok ? 'PASS' : 'FAIL'}  ${item.name}${item.ok ? '' : `  -> ${item.detail}`}`)
  if (!item.ok) failed += 1
}
console.log(`\n共 ${results.length} 项，失败 ${failed} 项`)
process.exit(failed === 0 ? 0 : 1)
