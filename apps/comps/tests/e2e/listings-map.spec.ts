import { expect, test, type Page } from './fixtures'

import { expectNoSidewaysScroll } from './helpers'
import { ADMIN_STATE } from './users'

// The Listings map (v2 PRD 07 §3, 06a §6, L6b) on the sample listings (all in Cagayan de Oro).
// The all-cities test (@write) adds one listing in Cebu City and deletes it again.
test.use({ storageState: ADMIN_STATE })

const map = (page: Page) => page.locator('#listingMap')
const pins = async (page: Page) => Number(await map(page).getAttribute('data-pins'))

async function open(page: Page, tab = 'active') {
  await page.addInitScript(() => localStorage.removeItem('zetaComps.listingsView'))
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/listings')
  await expect(page.locator('.lcard').first()).toBeVisible()
  if (tab !== 'active') await page.locator(`#ltab-${tab}`).click()
  await expect(map(page)).toHaveAttribute('data-pins', /\d/)
}

test('map and list by default; pins by status, drafts never drawn (LST-001, MAP-006)', async ({ page }) => {
  await open(page, 'all')
  await expect(page.locator('#lMapToggle')).toHaveText('Hide map')
  await expect(page.locator('#lMapToggle')).toHaveAttribute('aria-pressed', 'true')
  const box = (await map(page).boundingBox())!
  const grid = (await page.locator('#lGrid').boundingBox())!
  expect(box.x).toBeLessThan(grid.x)
  // 7 published listings with a pin; the draft has none on the map.
  expect((await pins(page)) + 2 * Number(await map(page).getAttribute('data-groups'))).toBeGreaterThanOrEqual(7)
  // Pins that overlap at the city view merge; the legend lists every status on the map.
  await expect(page.locator('.lkey')).toHaveText(['Active', 'Reserved', 'Off market', 'Sold or leased'])
  await page.locator('#ltab-drafts').click()
  await expect(map(page)).toHaveAttribute('data-pins', '0')
  await expect(map(page).locator('.mapnorth')).toHaveText('Cagayan de Oro City · N ↑')
})

test('Hide map is remembered on reload (LST-050)', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  await page.goto('/listings')
  await expect(map(page)).toBeVisible()
  await page.locator('#lMapToggle').click()
  await expect(map(page)).toHaveCount(0)
  await expect(page.locator('#lMapToggle')).toHaveAttribute('aria-label', 'Show map')
  await page.reload()
  await expect(page.locator('.lcard').first()).toBeVisible()
  await expect(map(page)).toHaveCount(0)
  await page.locator('#lMapToggle').click()
  await expect(map(page)).toBeVisible()
})

test('a pin opens the pop-up; See details opens the panel (MAP-008)', async ({ page }) => {
  await open(page)
  const pin = page.locator('.lpin').first()
  await pin.click()
  const pop = page.locator('#lpop')
  await expect(pop).toBeVisible()
  await expect(page.locator('#lpopSee')).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(pop).toHaveCount(0)
  await pin.focus()
  await page.keyboard.press('Enter')
  await expect(pop).toBeVisible()
  await page.locator('#lpopSee').click()
  await expect(page.locator('#listingPanel')).toBeVisible()
  await expect(page.locator('.lpin.psel')).toHaveCount(1)
})

test('a group narrows the list; Show the whole city clears it (LST-053, MAP-021)', async ({ page }) => {
  await open(page, 'all')
  const group = page.locator('.lgroup').first()
  await expect(group).toBeVisible()
  const n = Number(await group.textContent())
  await expect(group).toHaveAttribute('aria-label', `${n} listings here. Zoom in.`)
  await group.click()
  await expect(page.locator('.lcard')).toHaveCount(n)
  await expect(page.locator('#lSub')).toHaveText(`In this part of the map. Show all 8`)
  await expect(page.locator('#mapWhole')).toBeVisible()
  await page.locator('#mapWhole').click()
  await expect(page.locator('.lcard')).toHaveCount(8)
  await expect(page.locator('#lSub')).toHaveText('Every status.')
})

test('hovering a card raises its pin (06a §5)', async ({ page }) => {
  await open(page)
  const id = await page.locator('.lpin.pa').first().getAttribute('data-id')
  await page.locator(`.lcard[data-id="${id}"]`).hover()
  await expect(page.locator(`.lpin[data-id="${id}"]`)).toHaveClass(/hov/)
})

test('full screen fills the window; Escape leaves it (MAP-011)', async ({ page }) => {
  await open(page)
  await page.locator('#mapFull').click()
  await expect(page.locator('#mapFull')).toHaveText('Exit full screen')
  const b = (await page.locator('.lmapcol').boundingBox())!
  expect(b.width).toBeGreaterThan(1400)
  await page.keyboard.press('Escape')
  await expect(page.locator('#mapFull')).toHaveText('Full screen')
})

test('phones: list first, the floating button swaps to the map (LST-051, LST-052)', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/listings')
  await expect(page.locator('.lcard').first()).toBeVisible()
  await expect(map(page)).toHaveCount(0)
  await expect(page.locator('#lMapToggle')).toHaveCount(0)
  await expect(page.locator('#lFloat')).toHaveText('Show map')
  await page.evaluate(() => window.scrollTo(0, 400))
  await page.locator('#lFloat').click()
  await expect(map(page)).toBeVisible()
  await expect(page.locator('.lcard')).toHaveCount(0)
  await expect(page.locator('#lFloat')).toHaveText('Show list')
  expect(await page.evaluate(() => window.scrollY)).toBe(0)
  await expectNoSidewaysScroll(page)
  await page.locator('#lFloat').click()
  await expect(page.locator('.lcard').first()).toBeVisible()
})

test.describe.serial('all cities', { tag: '@write' }, () => {
  test('two cities: zoom out to all cities, then open one (MAP-009, MAP-010)', async ({ page, baseURL }) => {
    const boot = await (await page.request.get('/api/bootstrap')).json()
    const cebu = boot.cities.find((c: { name: string }) => c.name === 'Cebu City')
    const place = boot.locations.find((l: { cityId: number }) => l.cityId === cebu.id)
    const lot = boot.types.find((t: { name: string }) => t.name === 'Residential lot')
    const res = await page.request.post('/api/listings', {
      headers: { origin: baseURL! },
      data: { mode: 'Sale', typeId: lot.id, placeId: place.id, propertyDetails: 'Blk 1 Lot 1', pin: `${place.lat.toFixed(5)}, ${place.lng.toFixed(5)}`, area: '200', price: '6,000,000', title: 'E2E lot in Cebu', publish: true },
    })
    expect(res.status(), await res.text()).toBe(201)
    const id = (await res.json()).listing.id
    try {
      await open(page)
      await expect(page.locator('#mapAllCities')).toBeVisible()
      await page.locator('#mapAllCities').click()
      await expect(map(page)).toHaveAttribute('data-bubbles', '2')
      await expect(map(page).locator('.mapnorth')).toHaveText('All cities · N ↑')
      await expect(page.getByRole('button', { name: 'Zoom out' })).toBeDisabled()
      await expect(page.locator('#lMapLegend')).toContainText('Each bubble is a city and its number of listings.')
      await page.getByRole('button', { name: 'Cebu City, 1 listing. Zoom in.' }).click()
      await expect(map(page)).toHaveAttribute('data-bubbles', '0')
      await expect(map(page).locator('.mapnorth')).toHaveText('Cebu City · N ↑')
      await expect(page.locator('#mapWhole')).toBeFocused()
      await expect(page.locator('#lMapLegend')).toContainText('3 more in other cities. Zoom out to see them.')
    } finally {
      await page.request.delete(`/api/listings/${id}`, { headers: { origin: baseURL! } })
    }
  })
})
