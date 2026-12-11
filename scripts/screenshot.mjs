import { chromium } from 'playwright'
import fs from 'node:fs'
import path from 'node:path'

const outDir = '/workspace/fingerprint-site-screenshots'
fs.mkdirSync(outDir, { recursive: true })

const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
})

const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
const consoleErrors = []
const pageErrors = []
page.on('console', (msg) => {
  if (msg.type() === 'error') consoleErrors.push(msg.text())
})
page.on('pageerror', (err) => pageErrors.push(String(err)))

await page.goto('http://127.0.0.1:5173/', { waitUntil: 'networkidle', timeout: 60000 })

// Wait for collectors / report to finish
await page.waitForFunction(
  () => {
    const text = document.body?.innerText || ''
    return text.includes('重新检测') && (text.includes('成功') || text.includes('Canvas') || text.includes('一致性评分'))
  },
  { timeout: 45000 },
).catch(() => {})

// Extra settle for WebRTC etc.
await page.waitForTimeout(4000)

const fullPath = path.join(outDir, 'home-full.png')
await page.screenshot({ path: fullPath, fullPage: true })

const heroPath = path.join(outDir, 'home-hero.png')
await page.screenshot({ path: heroPath, fullPage: false })

const bodyText = await page.locator('body').innerText()
const result = {
  fullPath,
  heroPath,
  consoleErrors,
  pageErrors,
  hasScore: /一致性评分/.test(bodyText),
  hasVisitor: /访客 ID/.test(bodyText),
  hasNetwork: /访问 IP/.test(bodyText),
  hasComingSoon: /即将支持/.test(bodyText),
  successBadges: (bodyText.match(/成功/g) || []).length,
  snippet: bodyText.slice(0, 1500),
}
console.log(JSON.stringify(result, null, 2))
await browser.close()
