import { expect, test, type Page } from './fixtures'

import { ADMIN_STATE } from './users'

// The simpler look (issue #120 B1): five text sizes, and one yellow button per view at most.
test.use({ storageState: ADMIN_STATE })

/** Text sizes outside the five, and yellow buttons a person can see and press (not one under a panel or dialog). */
const probe = () => {
  const five = ['12px', '14px', '16px', '20px', '28px']
  const off = new Set<string>()
  const yellow: string[] = []
  for (const el of document.body.querySelectorAll<HTMLElement>('*')) {
    const r = el.getBoundingClientRect()
    const css = getComputedStyle(el)
    if (r.width < 2 || r.height < 2 || css.visibility === 'hidden') continue
    const text = [...el.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && n.textContent!.trim())
    const field = el.matches('select, textarea, input:not([type="checkbox"], [type="radio"], [type="range"], [type="file"])')
    if ((text || field) && !five.includes(css.fontSize)) off.add(`${css.fontSize} ${el.tagName}#${el.id}.${el.getAttribute('class') ?? ''}`)
    if (el.matches('a, button') && css.backgroundColor === 'rgb(254, 221, 0)') {
      const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
      if (top && el.contains(top)) yellow.push(el.textContent!.trim())
    }
  }
  return { off: [...off], yellow }
}

const VIEWS: { name: string; url: string; ready: string; act?: (page: Page) => Promise<void> }[] = [
  { name: 'Listings', url: '/listings', ready: '.lcard' },
  {
    name: 'Listing panel',
    url: '/listings',
    ready: '.lcard',
    act: async (page) => {
      await page.locator('.lcard').first().click()
      await expect(page.locator('#lpMain')).toBeVisible()
      await page.locator('#lpt-price').click()
    },
  },
  {
    name: 'Price picker',
    url: '/listings',
    ready: '.lcard',
    act: async (page) => {
      await page.locator('#lPrice').click()
      await expect(page.locator('#lPrShow')).toBeVisible()
    },
  },
  { name: 'Listing form', url: '/listings/new', ready: '#lfNext' },
  { name: 'Closed deals', url: '/deals', ready: '.drow' },
  {
    name: 'Deal panel',
    url: '/deals',
    ready: '.drow',
    act: async (page) => {
      await page.locator('.drow').first().click()
      await expect(page.locator('#dpEdit')).toBeVisible()
    },
  },
  { name: 'Closed deal form', url: '/deals/new', ready: '#aSave' },
  { name: 'Market rates', url: '/market-rates', ready: '#summary tbody tr' },
  { name: 'CMA', url: '/cma', ready: '#sArea' },
  { name: 'Settings, places', url: '/settings', ready: 'tbody tr' },
  { name: 'Settings, types', url: '/settings?tab=types', ready: 'tbody tr' },
  { name: 'Settings, cities', url: '/settings?tab=cities', ready: 'tbody tr' },
]

for (const size of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
  test(`every view keeps to five text sizes and one yellow button at ${size.width} px (#120, B1)`, async ({ page }) => {
    test.setTimeout(90_000)
    await page.setViewportSize(size)
    for (const v of VIEWS) {
      await page.goto(v.url)
      await expect(page.locator(v.ready).first()).toBeVisible()
      await v.act?.(page)
      const got = await page.evaluate(probe)
      expect.soft(got.off, `${v.name}: text sizes`).toEqual([])
      expect.soft(got.yellow.length, `${v.name}: yellow buttons ${got.yellow.join(', ')}`).toBeLessThanOrEqual(1)
    }
  })
}

test('the main screens have a visible title and share one left line and one width (#120, B1)', async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 900 })
  const at = async (url: string, sel: string, frame = 'main') => {
    await page.goto(url)
    await expect(page.locator(sel).first()).toBeVisible()
    const h1 = (await page.locator('h1').boundingBox())!
    const box = (await page.locator(sel).first().boundingBox())!
    const main = (await page.locator(frame).boundingBox())!
    expect(h1.height, url).toBeGreaterThan(20)
    expect(Math.abs(h1.x - box.x), `${url}: ${sel} on the title's left line`).toBeLessThanOrEqual(1)
    return Math.round(main.width)
  }
  expect(await at('/listings', '.lsearch')).toBeLessThanOrEqual(1400)
  expect(await at('/deals', '.pillbar')).toBeLessThanOrEqual(1400)
  expect(await at('/market-rates', '.pillbar')).toBeLessThanOrEqual(1400)
  expect(await at('/cma', '.card')).toBeLessThanOrEqual(1400)
  expect(await at('/settings', '.card')).toBeLessThanOrEqual(1080)
  expect(await at('/deals/new', '.card')).toBeLessThanOrEqual(1080)
  expect(await at('/listings/new', '.lfsteps', '.lfwrap')).toBeLessThanOrEqual(1080)
})
