import { expect, test, type Page } from './fixtures'

import {  } from './helpers'
import { ADMIN_STATE } from './users'

// The Closed deals map and the Settings dialog map (app PRD §9, MAP-001..009, SET-009, R12) on
// the Appendix D set. Markers are canvas paths, so tests read the Leaflet map from its element.
test.use({ storageState: ADMIN_STATE })

type Deal = { id: number; lat: number; lng: number; pp: number; details: string | null; location: { name: string } }
const WIDE = { width: 1440, height: 900 }

async function open(page: Page, size = WIDE) {
  await page.setViewportSize(size)
  await page.goto('/deals')
  await expect(page.locator('#listCount')).toHaveText(/\d+ closed deal/)
  await expect(page.locator('#dealMap')).toHaveAttribute('data-markers', /\d+/)
}
/** A lat/lng → page pixel, through the map on #dealMap (or another map element). */
const pagePoint = (page: Page, lat: number, lng: number, sel = '#dealMap') =>
  page.locator(sel).evaluate(
    (el, ll) => {
      const map = (el as HTMLElement & { __map: { latLngToContainerPoint: (x: [number, number]) => { x: number; y: number } } }).__map
      const p = map.latLngToContainerPoint([ll.lat, ll.lng])
      const r = el.getBoundingClientRect()
      return { x: r.left + p.x, y: r.top + p.y }
    },
    { lat, lng },
  )
const zoom = (page: Page, sel = '#dealMap') => page.locator(sel).evaluate((el) => (el as HTMLElement & { __map: { getZoom: () => number } }).__map.getZoom())
/** A page point on the deals map at least 40 px from every deal dot and clear of the buttons. */
async function emptySpot(page: Page) {
  const box = (await page.locator('#dealMap').boundingBox())!
  const pts = await Promise.all((await deals(page)).map((d) => pagePoint(page, d.lat, d.lng)))
  for (let y = box.y + 80; y < box.y + box.height - 80; y += 20)
    for (let x = box.x + 80; x < box.x + box.width - 80; x += 20) if (pts.every((q) => Math.hypot(q.x - x, q.y - y) > 40)) return { x, y }
  throw new Error('no empty spot')
}
const deals = async (page: Page): Promise<Deal[]> => (await (await page.request.get('/api/deals')).json()).deals

test('one marker per visible deal; type colors or price shades, with the legend (MAP-001, MAP-009)', async ({ page }) => {
  await open(page)
  await expect(page.locator('#dealMap')).toHaveAttribute('data-markers', '72')
  await expect(page.locator('#mapLegend .k')).toHaveText(['Residential lot', 'House and lot', 'Commercial lot', 'Condo unit', 'Beach lot', '8 other types (10 deals). Pick a type to see them alone.'])
  await page.locator('#fType').selectOption({ label: 'Residential lot' })
  await expect(page.locator('#mapLegend .grad')).toHaveText(/Lower per sqm\s+Higher/)
  await expect(page.locator('#mapLegend .grad i')).toHaveCount(5)
  const n = (await page.locator('#listCount').textContent())!.match(/\d+/)![0]
  await expect(page.locator('#dealMap')).toHaveAttribute('data-markers', n)
  await page.locator('#dSearch').fill('b22-l27')
  await expect(page.locator('#dealMap')).toHaveAttribute('data-markers', '1')
})

test('hover links map and list; a marker click opens and scrolls to its row (MAP-002)', async ({ page }) => {
  await open(page)
  await page.locator('#fType').selectOption({ label: 'Condo unit' })
  const d = (await deals(page)).find((x) => x.details === 'Tower 2, 22E')!
  // The map may still be redrawing its dots after the filter: move again until the dot is there.
  let p = { x: 0, y: 0 }
  await expect(async () => {
    p = await pagePoint(page, d.lat, d.lng)
    await page.mouse.move(p.x + 40, p.y + 40)
    await page.waitForTimeout(60) // Leaflet drops a move that follows another within 32 ms
    await page.mouse.move(p.x, p.y)
    await expect(page.locator(`.drow[data-id="${d.id}"]`)).toHaveClass(/hov/, { timeout: 500 })
  }).toPass({ timeout: 8000 })
  await page.mouse.move(p.x + 200, p.y + 200)
  await expect(page.locator(`.drow[data-id="${d.id}"]`)).not.toHaveClass(/hov/)
  await page.mouse.click(p.x, p.y)
  await expect(page.locator(`.drow[data-id="${d.id}"]`)).toHaveAttribute('aria-expanded', 'true')
  await expect(page.locator('#pinCard')).toHaveCount(0) // a marker click never drops a pin
  await expect(page.locator(`.drow[data-id="${d.id}"]`)).toBeInViewport()
})

test('the selected deal shows the black price per sqm tooltip in full (MAP-003)', async ({ page }) => {
  await open(page)
  await page.locator('#dSearch').fill('b22-l27')
  await expect(page.locator('#listCount')).toHaveText('1 closed deal found')
  await page.locator('.drow').first().click()
  const tip = page.locator('.leaflet-tooltip.seltip')
  await expect(tip).toHaveText('₱37,069 / sqm')
  await expect(tip).toHaveCSS('background-color', 'rgb(0, 0, 0)')
  await expect(tip).toHaveCSS('color', 'rgb(255, 255, 255)')
})

for (const size of [{ width: 390, height: 844 }, WIDE]) {
  test(`place labels never overlap and are at least 12 px at ${size.width}×${size.height} (R12, MAP-004)`, async ({ page }) => {
    await open(page, size)
    await page.locator('#dealMap').scrollIntoViewIfNeeded()
    await expect(page.locator('.mlab').first()).toBeVisible()
    const boxes = await page.locator('.mlab').evaluateAll((els) => els.map((e) => ({ r: e.getBoundingClientRect().toJSON(), fs: parseFloat(getComputedStyle(e).fontSize) })))
    expect(boxes.length).toBeGreaterThan(1)
    for (const b of boxes) expect(b.fs).toBeGreaterThanOrEqual(12)
    for (let i = 0; i < boxes.length; i++)
      for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i].r
        const b = boxes[j].r
        expect(a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top, `labels ${i} and ${j} overlap`).toBe(false)
      }
  })
}

test('drop a pin: card "Near Centrio", Escape removes it; outside the Philippines toasts (MAP-005, MAP-014)', async ({ page }) => {
  await open(page)
  await page.locator('#fLoc').selectOption({ label: 'Centrio' })
  // 300 m south of Centrio's center: its deals are the nearest saved pins, 159 m away.
  const p = await pagePoint(page, 8.478 - 300 / 111_195, 124.647)
  await page.mouse.click(p.x, p.y)
  const card = page.getByRole('dialog', { name: 'New pin' })
  await expect(card).toBeVisible()
  await expect(card.locator('#pinNear')).toHaveText('Near Centrio')
  await expect(card.locator('#pinXY')).toHaveText(/^8\.47\d{3}, 124\.64\d{3}$/)
  await expect(card.getByRole('button', { name: '+ Add a deal here' })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(card).toHaveCount(0)
  await page.mouse.click(p.x, p.y)
  await card.getByRole('button', { name: 'Remove the pin' }).click()
  await expect(card).toHaveCount(0)
  // The sea west of Palawan, beyond 116.0° E (MAP-014).
  await page.locator('#dealMap').evaluate((el) => (el as HTMLElement & { __map: { setView: (c: [number, number], z: number) => void } }).__map.setView([10.5, 115.5], 13))
  const box = (await page.locator('#dealMap').boundingBox())!
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
  await expect(page.locator('#toast')).toHaveText('That spot is outside the Philippines.')
  await expect(card).toHaveCount(0)
})

test('"+ Add a deal here" starts a deal at the pin, asking first when a draft has text (§7.4.9)', async ({ page }) => {
  await open(page)
  await page.getByRole('link', { name: '+ Add a deal' }).click()
  await page.locator('#aArea').fill('123')
  await page.getByRole('link', { name: 'Closed deals', exact: true }).click()
  await expect(page.locator('#dealMap')).toHaveAttribute('data-markers', '72')
  const p = await pagePoint(page, 8.462, 124.629 - 150 / 110_000) // 150 m west of Pueblo de Oro's center
  await page.mouse.click(p.x, p.y)
  await page.getByRole('button', { name: '+ Add a deal here' }).click()
  const dlg = page.getByRole('dialog', { name: 'Start a new deal at this pin?' })
  await expect(dlg).toContainText('You have an unsaved deal in the add form. Starting here will clear it.')
  await dlg.getByRole('button', { name: 'Start new deal' }).click()
  await expect(page).toHaveURL(/\/deals\/new$/)
  await expect(page.locator('#aPin')).toHaveValue(/^8\.46\d{3}, 124\.62\d{3}$/)
  await expect(page.locator('#aArea')).toHaveValue('')
  await expect(page.locator('#aLoc')).toHaveValue('Pueblo de Oro')
  await expect(page.locator('#aLocHint')).toHaveText('suggested from the pin, change it if wrong')
})

test('the wheel zooms at once around the pointer, about 1.22 times per 100 px (MAP-002)', async ({ page }) => {
  await open(page, { width: 1280, height: 720 })
  await page.locator('#dealMap').scrollIntoViewIfNeeded()
  const z0 = await zoom(page)
  const box = (await page.locator('#dealMap').boundingBox())!
  const y0 = await page.evaluate(() => window.scrollY)
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.wheel(0, -100)
  await expect.poll(() => zoom(page)).toBeGreaterThan(z0)
  expect(await zoom(page)).toBeCloseTo(z0 + Math.log2(1.22), 1)
  // The page does not scroll under the map.
  expect(await page.evaluate(() => window.scrollY)).toBe(y0)
  await expect(page.locator('#mapAll')).toHaveText('Show all deals')
})

test('zoom box and keys zoom 1.6 times; arrows move 90 px; "Show all deals" fits again (MAP-003, 07 §4.1)', async ({ page }) => {
  await open(page)
  await expect(page.locator('#mapAll')).toHaveCount(0)
  await expect(page.locator('#dealMap .leaflet-control-zoom')).toHaveCount(0)
  const z0 = await zoom(page)
  await page.getByRole('button', { name: 'Zoom in' }).click()
  await expect.poll(() => zoom(page)).toBeCloseTo(z0 + Math.log2(1.6), 2)
  await page.waitForTimeout(400) // Leaflet ignores key zooms during the zoom animation
  await page.locator('#dealMap').focus()
  await page.keyboard.press('Minus')
  await expect.poll(() => zoom(page)).toBeCloseTo(z0, 2)
  await page.waitForTimeout(400)
  const before = await pagePoint(page, 8.48, 124.65)
  await page.keyboard.press('ArrowLeft')
  await expect.poll(async () => Math.round((await pagePoint(page, 8.48, 124.65)).x - before.x)).toBe(90)
  await page.locator('#mapAll').click()
  await expect(page.locator('#mapAll')).toHaveCount(0)
  await expect(page.locator('#dealMap')).toBeFocused()
  await expect.poll(() => zoom(page)).toBeCloseTo(z0, 2)
  // Zoom out is disabled one level out from the fit.
  for (let i = 0; i < 3; i++) {
    if (await page.getByRole('button', { name: 'Zoom out' }).isEnabled()) await page.getByRole('button', { name: 'Zoom out' }).click()
    await page.waitForTimeout(400)
  }
  await expect(page.getByRole('button', { name: 'Zoom out' })).toBeDisabled()
  expect(await zoom(page)).toBeCloseTo(z0 - 1, 1)
})

test('a double click does not zoom (07 §1)', async ({ page }) => {
  await open(page)
  const z0 = await zoom(page)
  const box = (await page.locator('#dealMap').boundingBox())!
  await page.mouse.dblclick(box.x + 30, box.y + box.height - 60)
  await page.waitForTimeout(300)
  expect(await zoom(page)).toBe(z0)
})

test('full screen fills the window and Escape leaves it (MAP-011)', async ({ page }) => {
  await open(page)
  const btn = page.locator('#mapFull')
  await expect(btn).toHaveText('Full screen')
  await expect(btn).toHaveAttribute('aria-pressed', 'false')
  await btn.click()
  await expect(btn).toHaveText('Exit full screen')
  await expect(btn).toHaveAttribute('aria-pressed', 'true')
  const col = (await page.locator('#mapcol').boundingBox())!
  expect(col).toMatchObject({ x: 0, y: 0, width: WIDE.width, height: WIDE.height })
  const map = (await page.locator('#dealMap').boundingBox())!
  expect(map.height).toBeGreaterThan(WIDE.height * 0.6)
  await page.keyboard.press('Escape')
  await expect(btn).toHaveText('Full screen')
  expect((await page.locator('#mapcol').boundingBox())!.width).toBeLessThan(WIDE.width)
})

test('the map hint shows until the map is first moved on this device (MAP-012)', async ({ page }) => {
  await open(page)
  await page.evaluate(() => localStorage.removeItem('zetaComps.mapHint'))
  await page.reload()
  const hint = page.locator('#mapMoveHint')
  await expect(hint).toHaveText('Drag the map to move around. Scroll, pinch or use + and − to zoom.')
  const p = await emptySpot(page)
  await page.mouse.move(p.x, p.y)
  await page.mouse.down()
  await page.mouse.move(p.x - 80, p.y, { steps: 5 })
  await page.mouse.up()
  await expect(hint).toHaveCount(0)
  // A drag never drops a pin (MAP-004).
  await expect(page.locator('#pinCard')).toHaveCount(0)
  await page.reload()
  await expect(page.locator('#listCount')).toHaveText(/closed deal/)
  await expect(hint).toHaveCount(0)
})

test('the pick map: a click sets the pin, a drag does not; it zooms, keeps its view and comes back (MAP-015, MAP-025, MAP-028, MAP-029)', async ({ page }) => {
  await page.setViewportSize(WIDE)
  await page.goto('/deals/new')
  const sel = '[data-testid="pinmap"]'
  const pm = page.getByTestId('pinmap')
  await expect(pm.locator('.leaflet-tile-pane')).toBeAttached()
  const fit = page.locator('#pickFit')
  await expect(fit).toHaveCount(0)
  const box = (await pm.boundingBox())!
  await pm.click({ position: { x: Math.round(box.width / 2), y: Math.round(box.height / 2) } })
  await expect(page.locator('#aPin')).toHaveValue(/^\d+\.\d{5}, \d+\.\d{5}$/)
  const z0 = await zoom(page, sel)
  await page.locator('.pinwrap').getByRole('button', { name: 'Zoom in' }).click()
  await expect.poll(() => zoom(page, sel)).toBeCloseTo(z0 + Math.log2(1.6), 1)
  await expect(fit).toHaveText('Show all deals')
  // A drag moves the map, never the pin.
  const was = await page.locator('#aPin').inputValue()
  await page.mouse.move(box.x + 200, box.y + 200)
  await page.mouse.down()
  await page.mouse.move(box.x + 260, box.y + 240, { steps: 5 })
  await page.mouse.up()
  await expect(page.locator('#aPin')).toHaveValue(was)
  // A pin typed outside the view: the map centres on it and keeps the zoom.
  const z1 = await zoom(page, sel)
  await page.locator('#aPin').fill('8.40000, 124.50000')
  await page.locator('#aPin').blur()
  await expect(pm).toHaveAttribute('data-pin', '8.4,124.5')
  const c = await pm.evaluate((el) => (el as HTMLElement & { __map: { getCenter: () => { lat: number; lng: number } } }).__map.getCenter())
  expect([c.lat.toFixed(3), c.lng.toFixed(3)]).toEqual(['8.400', '124.500'])
  expect(await zoom(page, sel)).toBeCloseTo(z1, 5)
  await fit.click()
  await expect(fit).toHaveCount(0)
})

test('attribution is visible on the deals map and the pin map (MAP-007)', async ({ page }) => {
  await open(page)
  await expect(page.locator('#dealMap .leaflet-control-attribution')).toContainText('OpenStreetMap contributors')
  await page.goto('/deals/new')
  await expect(page.getByTestId('pinmap').locator('.leaflet-control-attribution')).toContainText('OpenStreetMap contributors')
})

test('dark mode filters the tiles only (MAP-008)', async ({ page }) => {
  test.skip(!/dark/.test(test.info().project.name), 'dark projects only')
  await open(page)
  const filter = await page.locator('#dealMap .leaflet-tile-pane').evaluate((el) => getComputedStyle(el).filter)
  expect(filter).toContain('invert')
  await page.locator('.drow').first().click()
  await expect(page.locator('.leaflet-tooltip.seltip')).toHaveCSS('background-color', 'rgb(0, 0, 0)')
  expect(await page.locator('#dealMap .leaflet-marker-pane').evaluate((el) => getComputedStyle(el).filter)).toBe('none')
})

test('no deals to show: place labels and the map message (§9.2.6)', async ({ page }) => {
  await open(page)
  await page.locator('#fType').selectOption({ label: 'Agricultural lot' })
  await page.locator('#fPeriod').selectOption({ label: 'Last 3 months' })
  await expect(page.locator('.mapmsg')).toHaveText('No closed deals match these filters.')
  await expect(page.locator('.mlab.muted').first()).toBeVisible()
  await page.route('**/api/bootstrap', async (r) => {
    const res = await r.fetch()
    await r.fulfill({ response: res, json: { ...(await res.json()), deals: [] } })
  })
  await page.goto('/deals')
  await expect(page.locator('.mapmsg')).toHaveText('No closed deals yet. Click the map to add one.')
})

test.describe('touch', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } })
  test('one finger over the map shows the two-finger note; the map does not move (MAP-023)', async ({ page }) => {
    test.skip(!/chromium/.test(test.info().project.name), 'synthetic touch events: Chromium')
    await page.goto('/deals')
    await expect(page.locator('#dealMap')).toHaveAttribute('data-markers', /\d+/)
    await expect(page.locator('#mapMoveHint')).toHaveText('Use two fingers to move the map. Pinch or use + and − to zoom.')
    const at = async () => page.locator('#dealMap').evaluate((el) => JSON.stringify((el as HTMLElement & { __map: { getCenter: () => unknown } }).__map.getCenter()))
    // The map fits the deals once they arrive (later on a deployment): wait until it stops moving.
    let c0 = await at()
    await expect
      .poll(async () => {
        const before = c0
        await page.waitForTimeout(400)
        c0 = await at()
        return c0 === before
      }, { timeout: 10_000 })
      .toBe(true)
    await page.locator('#dealMap').evaluate((el) => {
      const r = el.getBoundingClientRect()
      const t = (y: number) => new Touch({ identifier: 1, target: el, clientX: r.left + r.width / 2, clientY: r.top + y })
      el.dispatchEvent(new TouchEvent('touchstart', { touches: [t(100)], bubbles: true, cancelable: true }))
      el.dispatchEvent(new TouchEvent('touchmove', { touches: [t(60)], bubbles: true, cancelable: true }))
    })
    await expect(page.locator('#dealMap .mapnote')).toHaveClass(/on/)
    await expect(page.locator('#dealMap .mapnote')).toHaveText('Use two fingers to move the map.')
    expect(await at()).toBe(c0)
    await expect(page.locator('#dealMap .mapnote')).not.toHaveClass(/on/, { timeout: 3000 })
    expect(await page.locator('#dealMap').evaluate((el) => getComputedStyle(el).touchAction)).toBe('pan-y')
    await page.locator('#mapFull').click()
    expect(await page.locator('#dealMap').evaluate((el) => getComputedStyle(el).touchAction)).toBe('none')
  })
})
