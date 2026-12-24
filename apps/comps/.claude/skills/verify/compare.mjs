/**
 * Side-by-side pictures of one screen, for the verify skill: the prototype on the left, the app on
 * the right, at 1440 and 390 px wide, light and dark.
 * Usage: node compare.mjs <screen> --proto <file.html> [--steps <file.mjs>] [--out <folder>] [--app <url>]
 */
import { mkdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'

import { chromium } from '@playwright/test'

// screen: [app path, what to wait for in the app, the prototype's address part]
const SCREENS = {
  listings: ['/listings', '.lcard', '#listings'],
  'add-listing': ['/listings/new', '#lfq-1', '#listing-form'],
  deals: ['/deals', '.drow', '#deals'],
  'add-deal': ['/deals/new', '#aType', '#add'],
  'market-rates': ['/market-rates', '#summary tbody tr', '#prices'],
  cma: ['/cma', '#sArea', '#value'],
  settings: ['/settings', 'tbody tr', '#settings'],
}
const SIZES = [{ width: 1440, height: 900 }, { width: 390, height: 844 }]

const { values: opt, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    proto: { type: 'string' },
    steps: { type: 'string' },
    out: { type: 'string', default: '/tmp/zeta-compare' },
    app: { type: 'string', default: 'http://localhost:3913' },
  },
})
const screen = positionals[0]
if (!SCREENS[screen] || !opt.proto) {
  console.error(`Usage: compare.mjs <${Object.keys(SCREENS).join('|')}> --proto <file.html> [--steps <file.mjs>] [--out <folder>]`)
  process.exit(1)
}
if (!['localhost', '127.0.0.1'].includes(new URL(opt.app).hostname)) {
  console.error('compare.mjs only opens a local app, never the live one.')
  process.exit(1)
}
const [url, ready, hash] = SCREENS[screen]
const steps = opt.steps ? await import(pathToFileURL(path.resolve(opt.steps)).href) : {}
const html = readFileSync(opt.proto, 'utf8')
mkdirSync(opt.out, { recursive: true })

// PW_CHROMIUM: a browser that is already installed, when Playwright's own cannot be downloaded.
const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM || undefined })
let problems = 0
const warn = (where, text) => {
  problems++
  console.log(`  ! ${where}: ${text}`)
}

/** Settles, takes the picture, and says what is wrong with the page. */
async function shoot(page, where) {
  await page.waitForLoadState('networkidle').catch(() => {})
  await page.waitForTimeout(600)
  const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  if (over > 0) warn(where, `scrolls sideways by ${over} px`)
  return (await page.screenshot()).toString('base64')
}

for (const colorScheme of ['light', 'dark']) {
  for (const viewport of SIZES) {
    const name = `${screen}-${viewport.width}-${colorScheme}`
    const left = await browser.newContext({ viewport, colorScheme })
    const right = await browser.newContext({ viewport, colorScheme, baseURL: opt.app })
    // The prototype is served from a made-up address, so it has storage like a real page.
    await left.route('http://prototype.test/**', (r) => r.fulfill({ contentType: 'text/html; charset=utf-8', body: html }))
    // No map pictures: OpenStreetMap does not allow automated use, and tests/e2e/fixtures.ts does the same.
    await right.route(/tile\.openstreetmap\.org|api\.maptiler\.com/, (r) => r.abort())
    const login = await right.request.post('/api/auth/login', {
      headers: { origin: opt.app },
      data: { email: 'e2e-jong@example.test', password: 'e2e-password-123' },
    })
    if (!login.ok()) throw new Error(`Could not sign in to ${opt.app} (${login.status()}). Is start.sh running?`)

    const proto = await left.newPage()
    const app = await right.newPage()
    app.on('pageerror', (e) => warn(name, `error in the app: ${e.message}`))
    await proto.goto(`http://prototype.test/${hash}`)
    await proto.waitForTimeout(500)
    await app.goto(url)
    await app.locator(ready).first().waitFor()
    await steps.proto?.(proto)
    await steps.app?.(app)
    const a = await shoot(proto, `${name}, prototype`)
    const b = await shoot(app, `${name}, app`)

    const sheet = await browser.newPage({ viewport: { width: viewport.width * 2 + 60, height: viewport.height + 80 } })
    await sheet.setContent(
      `<style>body{margin:20px;font:600 18px system-ui;background:#888;color:#fff}div{display:flex;gap:20px}figure{margin:0}img{display:block;margin-top:8px}</style>
       <div><figure>Prototype<img src="data:image/png;base64,${a}"></figure><figure>App<img src="data:image/png;base64,${b}"></figure></div>`,
    )
    const file = path.join(opt.out, `${name}.png`)
    await sheet.screenshot({ path: file })
    console.log(file)
    await sheet.close()
    await left.close()
    await right.close()
  }
}
await browser.close()
console.log(problems ? `${problems} problem(s) above. Now open every picture.` : 'No sideways scroll or page errors. Now open every picture.')
