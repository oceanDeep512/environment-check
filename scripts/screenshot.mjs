import { chromium } from 'playwright'
import fs from 'node:fs'
import path from 'node:path'

const outDir = '/opt/cursor/artifacts'
fs.mkdirSync(outDir, { recursive: true })

const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--enable-unsafe-webgpu'],
})

const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
const consoleErrors = []
const pageErrors = []
page.on('console', (msg) => {
  if (msg.type() === 'error') consoleErrors.push(msg.text())
})
page.on('pageerror', (err) => pageErrors.push(String(err)))

await page.goto('http://127.0.0.1:5173/', { waitUntil: 'networkidle', timeout: 90000 })

await page.waitForFunction(
  () => {
    const text = document.body?.innerText || ''
    return (
      text.includes('重新检测') &&
      !text.includes('检测中…') &&
      (text.includes('真实性评分') || text.includes('评分规则'))
    )
  },
  { timeout: 90000 },
).catch(() => {})

// Extra settle for WebRTC / integrity / speech voices
await page.waitForTimeout(6000)

const fullPath = path.join(outDir, 'home-full.png')
await page.screenshot({ path: fullPath, fullPage: true })

const heroPath = path.join(outDir, 'home-hero.png')
await page.screenshot({ path: heroPath, fullPage: false })

// Scroll to scoring rules
await page.evaluate(() => {
  const el = [...document.querySelectorAll('h2, h3, .font-semibold')].find((n) =>
    (n.textContent || '').includes('评分规则'),
  )
  el?.scrollIntoView({ behavior: 'instant', block: 'start' })
})
await page.waitForTimeout(400)
const rulesPath = path.join(outDir, 'home-score-rules.png')
await page.screenshot({ path: rulesPath, fullPage: false })

const bodyText = await page.locator('body').innerText()
const keys = [
  'WebGPU',
  'DOMRect',
  '语音合成',
  '媒体编解码',
  '权限状态',
  '无痕模式',
  '广告拦截',
  '谎言 / 篡改检测',
  '评分规则与权重',
  '未实现',
  '数据来源',
]
const present = Object.fromEntries(keys.map((k) => [k, bodyText.includes(k)]))

const result = {
  fullPath,
  heroPath,
  rulesPath,
  consoleErrors,
  pageErrors,
  present,
  hasScore: /真实性评分/.test(bodyText),
  hasVisitor: /访客 ID/.test(bodyText),
  hasNetwork: /访问 IP/.test(bodyText),
  hasComingSoon: /未实现/.test(bodyText),
  successBadges: (bodyText.match(/成功/g) || []).length,
  unsupportedBadges: (bodyText.match(/不可用/g) || []).length,
  snippet: bodyText.slice(0, 2500),
}
console.log(JSON.stringify(result, null, 2))
await browser.close()

if (pageErrors.length) process.exitCode = 2
