import { expect, test, type Page } from './fixtures'

import { expectNoSidewaysScroll, pickPlace } from './helpers'
import { ADMIN_STATE } from './users'

// Jong's production QA of 16 Dec 2026 (GitHub #67 to #97): one check per issue that the other
// specs do not already hold. Read only unless tagged @write.
test.use({ storageState: ADMIN_STATE })

const LAPTOP = { width: 1440, height: 900 }
const PHONE = { width: 390, height: 844 }
const box = async (page: Page, sel: string) => (await page.locator(sel).first().boundingBox())!
const css = (page: Page, sel: string, prop: string) => page.locator(sel).first().evaluate((el, p) => getComputedStyle(el).getPropertyValue(p), prop)

async function newListing(page: Page, size = LAPTOP) {
  await page.setViewportSize(size)
  await page.goto('/listings/new')
  await expect(page.locator('#lfq-1')).toBeVisible()
}
/** What is really on top at the middle of `sel`: the element itself, or a child of it. */
const onTop = (page: Page, x: number, y: number, sel: string) => page.evaluate(([px, py, s]) => !!document.elementFromPoint(px as number, py as number)?.closest(s as string), [x, y, sel])

test('#67 the pick map is as tall as the fields, 4 : 3 on phones (MAP-024)', async ({ page }) => {
  await newListing(page, { width: 1280, height: 900 })
  await page.locator('#lfNext').click()
  await expect(page.getByTestId('pinmap').locator('.leaflet-tile-pane')).toBeAttached()
  const [m, f] = [await box(page, '.pinwrap'), await box(page, '.lfcol')]
  expect(m.height).toBeGreaterThanOrEqual(340)
  expect(Math.abs(m.height - Math.max(340, f.height))).toBeLessThanOrEqual(1)
  await page.setViewportSize(PHONE)
  const p = await box(page, '.pinwrap')
  expect(p.width / p.height).toBeCloseTo(4 / 3, 1)
  await expectNoSidewaysScroll(page)
})

test('#67 full screen keeps the pin and the form in step; a moved view survives the steps (MAP-025, MAP-026)', async ({ page }) => {
  await newListing(page)
  await page.locator('#lfNext').click()
  const wrap = page.locator('.pinwrap')
  await wrap.getByRole('button', { name: 'Full screen' }).click()
  await expect(wrap).toHaveClass(/full/)
  expect(await wrap.boundingBox()).toEqual({ x: 0, y: 0, ...LAPTOP })
  await expect(page.locator('#pickCap')).toContainText('Zoom in and click the exact spot of the property.')
  // Going full screen is not a move: nothing to bring back yet.
  await page.waitForTimeout(300)
  await expect(page.locator('#pickFit')).toHaveCount(0)
  await page.mouse.click(700, 500)
  const pin = await page.locator('#lfPin').inputValue()
  expect(pin).toMatch(/^\d+\.\d{5}, \d+\.\d{5}$/)
  await expect(page.locator('#pickCap')).toContainText(`Pin ${pin}`)
  await page.keyboard.press('Escape')
  await expect(wrap).not.toHaveClass(/full/)
  await expect(wrap.getByRole('button', { name: 'Full screen' })).toBeFocused()
  await expect(page.locator('#lfPin')).toHaveValue(pin)

  await wrap.getByRole('button', { name: 'Zoom in' }).click()
  await expect(page.locator('#pickFit')).toHaveText('Show the whole city')
  const zoom = () => page.getByTestId('pinmap').evaluate((el) => (el as HTMLElement & { __map: { getZoom: () => number } }).__map.getZoom())
  await page.waitForTimeout(400)
  const z = await zoom()
  await pickPlace(page, 'Pueblo de Oro', 'lfPlace')
  expect(await zoom()).toBeCloseTo(z, 5)
  await page.locator('#lfs-3').click()
  await page.locator('#lfs-2').click()
  await expect(page.locator('#pickFit')).toBeVisible()
  expect(await zoom()).toBeCloseTo(z, 5)
  await page.locator('#pickFit').click()
  await expect(page.locator('#pickFit')).toHaveCount(0)
})

test('#69 the layer tile: named for the other view, kept, never moves the pin; no name sits under a button (MAP-031 to MAP-034)', async ({ page }) => {
  await page.setViewportSize(LAPTOP)
  await page.goto('/deals/new')
  await expect(page.getByTestId('pinmap').locator('.leaflet-tile-pane')).toBeAttached()
  const tile = page.locator('#mapTile')
  test.skip((await tile.count()) === 0, 'no MapTiler key on this server')
  await page.locator('#aPin').fill('8.47000, 124.65000')
  await expect(tile).toHaveText('Satellite')
  await expect(tile).toHaveAccessibleName('Show the satellite view')
  await tile.click()
  await expect(tile).toHaveText('Default')
  await expect(page.locator('#aPin')).toHaveValue('8.47000, 124.65000')
  for (const url of ['/deals', '/listings']) {
    await page.goto(url)
    await expect(page.locator('#mapTile')).toHaveText('Default')
    await page.waitForTimeout(400)
    const under = await page.evaluate(() => {
      const hit = (a: DOMRect, b: DOMRect) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top
      const names = [...document.querySelectorAll('.mlab')].map((e) => e.getBoundingClientRect())
      const ctl = [...document.querySelectorAll('.mapwrap :is(.mapbtn, .maptile, .lzoom, .leaflet-control)')].map((e) => e.getBoundingClientRect())
      const tiles = ctl.filter((_, i) => i >= 0)
      return { names: names.length, bad: names.filter((n) => tiles.some((c) => hit(n, c))).length }
    })
    expect(under.bad).toBe(0)
  }
})

test('#70 dropdowns, number boxes, dates and the place search have the app look', async ({ page }) => {
  await page.setViewportSize(LAPTOP)
  await page.goto('/deals/new')
  await expect(page.locator('#aType')).toBeEnabled()
  expect(await css(page, '#aType', 'appearance')).toBe('none')
  expect(await css(page, '#aType', 'background-image')).toContain('6b6f78')
  expect(await css(page, '#aArea', 'appearance')).toBe('textfield')
  const d = await box(page, '#aDate')
  expect(d.height).toBe(44)
  expect(await css(page, '#aDate', 'flex-direction')).toBe('row')
  // The magnifier is inside the box on the left, with the text after it.
  expect(await css(page, '#aLoc', 'padding-left')).toBe('36px')
  expect(await css(page, '.pphelp', 'font-weight')).toBe('400')
  await page.locator('#aLoc').click()
  const [list, help] = [await box(page, '.pplist'), await box(page, '.pphelp')]
  expect(list.y).toBeGreaterThanOrEqual(help.y + help.height)
  await page.keyboard.press('Escape')
  await page.locator('#aDate').click()
  expect((await box(page, '.calpop')).width).toBe(320)
  await page.locator('.calpop').getByLabel('Month', { exact: true }).selectOption('8').catch(() => {})
  const cut = await page.locator('.calpop select').evaluateAll((els) => els.map((el) => el.scrollWidth > el.clientWidth))
  expect(cut).toEqual([false, false])
  await newListing(page)
  await page.locator('#lfNext').click()
  expect(await css(page, '#lfPlace', 'padding-left')).toBe('36px')
  await page.goto('/deals/new')
  await page.locator('#aDate').click()
  expect(await css(page, '.calday:not(.today):not(.on)', 'font-weight')).toBe('400')
})

test('#71 #84 #83 the seller block: two columns, the platform menu by keyboard, the number spaced while typing', async ({ page }) => {
  await newListing(page, { width: 1280, height: 900 })
  await page.locator('#lfs-6').click()
  const [email, social] = [await box(page, '#lfEmail'), await box(page, '.socf')]
  expect(Math.abs(email.y - social.y)).toBeLessThanOrEqual(1)
  for (const id of ['#lfSocial', '#lfEmail'])
    expect(
      await page.locator(id).evaluate((el) => {
        const i = el as HTMLInputElement
        const cs = getComputedStyle(i)
        const c = document.createElement('canvas').getContext('2d')!
        c.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`
        return c.measureText(i.placeholder).width <= i.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight)
      }),
      `${id} placeholder fits`,
    ).toBe(true)
  const btn = page.locator('#lfSocialPlatform')
  await expect(btn).toHaveAccessibleName('Platform: Facebook')
  await btn.focus()
  await page.keyboard.press('ArrowDown')
  const list = page.getByRole('listbox', { name: 'Platform' })
  await expect(list.getByRole('option')).toHaveCount(6)
  await expect(list.locator('svg.socic')).toHaveCount(6)
  await expect(list.getByRole('option', { name: 'Facebook' })).toHaveAttribute('aria-selected', 'true')
  await page.keyboard.press('t')
  await page.keyboard.press('Enter')
  await expect(btn).toContainText('TikTok')
  await expect(page.locator('#lfSocial')).toBeFocused()
  await page.locator('#lfPhone').pressSequentially('09170000000')
  await expect(page.locator('#lfPhone')).toHaveValue('917 000 0000')
})

test('#72 a step shows what publishing needs only after it was left', async ({ page }) => {
  await newListing(page)
  await page.locator('#lfNext').click()
  await expect(page.locator('#lfq-2')).toBeVisible()
  await expect(page.locator('.lfsneed')).toHaveCount(0)
  await page.locator('#lfNext').click()
  await expect(page.locator('#lfq-3')).toBeVisible()
  await expect(page.locator('.lfsneed')).toHaveCount(0)
  await page.locator('#lfBack').click()
  await expect(page.locator('.lfsneed').getByRole('button')).toHaveText(['map pin', 'subdivision or area'])
})

test('#73 #74 every step has the same width; small labels, the flag, the Photos label', async ({ page }) => {
  await newListing(page)
  const first = await box(page, '.lfcard')
  expect(await css(page, '.lftile', 'align-items')).toBe('flex-start')
  expect(await css(page, '.lfnum', 'text-transform')).toBe('none')
  await expect(page.locator('#lfs-7 .num svg')).toHaveCount(1)
  for (const n of [2, 3, 4, 5, 6, 7]) {
    await page.locator(`#lfs-${n}`).click()
    await expect(page.locator(`#lfq-${n}`)).toBeVisible()
    const b = await box(page, '.lfcard')
    expect([Math.round(b.x), Math.round(b.width)], `step ${n}`).toEqual([Math.round(first.x), Math.round(first.width)])
    if (n === 4) await expect(page.locator('#lfPhotosL')).toHaveText('Photos')
    if (n === 2) expect([await css(page, '.lflab', 'font-size'), await css(page, '.lflab', 'font-weight')]).toEqual(['12px', '600'])
    if (n === 6) {
      await page.locator('#lfComm').fill('3')
      const [pct, inp] = [await box(page, '.lfaffix .pct'), await box(page, '#lfComm')]
      expect(pct.x - inp.x).toBeLessThan(20)
      expect(Math.abs(inp.width - (await box(page, '#lfSigned')).width)).toBeLessThanOrEqual(1)
    }
  }
  await expect(page.locator('.lfprev .sash')).toHaveText('Needs attention')
})

test('#81 side panels and the top bar cover the map buttons', async ({ page }) => {
  await page.setViewportSize({ width: 820, height: 900 })
  await page.goto('/deals')
  await page.locator('.drow').first().click()
  await expect(page.locator('#dealPanel')).toBeVisible()
  await page.evaluate(() => window.scrollTo(0, 0))
  const z = await box(page, '.mapwrap .lzoom')
  expect(await onTop(page, z.x + z.width / 2, z.y + 20, '#dealPanel')).toBe(true)

  await page.setViewportSize({ width: 1440, height: 600 })
  await page.goto('/deals/new')
  await expect(page.locator('.pinwrap .mapfull')).toBeVisible()
  const b = await box(page, '.pinwrap .mapfull')
  await page.evaluate((y) => window.scrollTo(0, y), b.y - 20)
  const after = await box(page, '.pinwrap .mapfull')
  expect(await onTop(page, after.x + after.width / 2, after.y + after.height / 2, '.top')).toBe(true)
})

test('#82 a sold listing has no price chip', async ({ page }) => {
  await page.setViewportSize(LAPTOP)
  await page.goto('/listings')
  await page.locator('#ltab-closed').click()
  for (const c of await page.locator('.lcard').all()) {
    await c.click()
    await expect(page.locator('#listingPanel .lpprice')).toBeVisible()
    await expect(page.locator('#listingPanel .pcchip')).toHaveCount(0)
    await page.locator('#lpClose').click()
  }
})

test('#85 #86 phones: one row of filter pills, step chips with their names', async ({ page }) => {
  await page.setViewportSize(PHONE)
  await page.goto('/listings')
  await expect(page.locator('#lMode')).toBeVisible()
  const ys = await page.locator('.lpills > *').evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().top + e.getBoundingClientRect().height / 2)))
  expect(Math.max(...ys) - Math.min(...ys)).toBeLessThanOrEqual(2)
  expect(await page.locator('.lpills').evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true)
  await expectNoSidewaysScroll(page)
  // The price picker still opens whole, under the bar.
  await page.locator('.lprbtn').click()
  await expect(page.locator('.lprfoot')).toBeInViewport()
  await newListing(page, PHONE)
  await expect(page.locator('.lfstep .short')).toHaveText(['Type', 'Place', 'Details', 'Photos', 'Price', 'Seller', 'Review'])
  for (const s of await page.locator('.lfstep .short').all()) expect((await s.boundingBox())!.width).toBeGreaterThan(10)
})

test('#87 a 300-character search does not widen the page', async ({ page }) => {
  await page.setViewportSize(LAPTOP)
  await page.goto('/listings')
  await page.locator('#lq').fill('x'.repeat(300))
  await expect(page.locator('#lEmpty')).toBeVisible()
  await expectNoSidewaysScroll(page)
})

test('#89 #76 a failed upload names its file and can be tried again, photos and documents alike', async ({ page }) => {
  await page.route('**/api/uploads', (r) => r.fulfill({ status: 503, contentType: 'application/json', body: '{"error":{"code":"storage_off"}}' }))
  await newListing(page)
  await page.locator('#lfs-4').click()
  await page.getByTestId('photoInput').setInputFiles({ name: 'qa-test-photo-1.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('x') })
  const photo = page.locator('.lfphoto.fail')
  await expect(photo).toContainText('qa-test-photo-1.jpg')
  await expect(photo.getByRole('button', { name: 'Try again qa-test-photo-1.jpg' })).toBeVisible()
  await photo.getByRole('button', { name: 'Remove qa-test-photo-1.jpg' }).click()
  await expect(photo).toHaveCount(0)
  await page.locator('#lfs-6').click()
  await page.locator('#lfDocs [data-slot="agreement"] .ldup').click()
  await page.getByTestId('formDocInput').setInputFiles({ name: 'agreement.pdf', mimeType: 'application/pdf', buffer: Buffer.from('x') })
  const doc = page.locator('.ldfile.fail')
  await expect(doc).toContainText('agreement.pdf')
  await expect(doc.getByRole('alert')).not.toBeEmpty()
  await expect(page.locator('#lfDocs [data-slot="agreement"]')).toContainText('Not attached yet')
  await doc.getByRole('button', { name: 'Remove agreement.pdf' }).click()
  await expect(doc).toHaveCount(0)
})

test('#90 each screen names its browser tab (A11Y-001)', async ({ page, request }) => {
  const boot = await (await request.get('/api/bootstrap')).json()
  const l = boot.listings[0] as { id: number; code: string }
  for (const [url, title] of [
    ['/listings', 'Listings'], ['/listings/new', 'Add a listing'], [`/listings/${l.id}/edit`, `Edit ${l.code}`], ['/deals', 'Closed deals'], ['/deals/new', 'Add a closed deal'],
    [`/deals/${boot.deals[0].id}/edit`, 'Edit closed deal'], ['/market-rates', 'Market rates'], ['/cma', 'Comparative Market Analysis'], ['/settings', 'Settings'],
  ]) {
    await page.goto(url)
    await expect(page).toHaveTitle(`${title} · Zeta Comps`)
  }
})

test('#95 the Asking price has its own tip', async ({ page }) => {
  await newListing(page)
  await page.locator('#lfs-5').click()
  await page.getByRole('button', { name: 'About asking price' }).click()
  await expect(page.locator('#tip')).toContainText('The price the seller is asking for now (for a rental, the monthly rent).')
})

test('#96 the empty Closed deals map: the note is whole and below the buttons, names clear of each other (CD-023)', async ({ page }) => {
  await page.route('**/api/bootstrap', async (r) => {
    const res = await r.fetch()
    await r.fulfill({ response: res, json: { ...(await res.json()), deals: [] } })
  })
  for (const size of [{ width: 500, height: 950 }, LAPTOP]) {
    await page.setViewportSize(size)
    await page.goto('/deals')
    const note = page.locator('.mapmsg')
    await expect(note).toHaveText('No closed deals yet. Click the map to add one.')
    await page.waitForTimeout(500)
    const r = await page.evaluate(() => {
      const hit = (a: DOMRect, b: DOMRect) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top
      const rect = (s: string) => [...document.querySelectorAll(s)].map((e) => e.getBoundingClientRect())
      const n = document.querySelector('.mapmsg')!
      const names = rect('.mlab')
      const ctl = rect('.mapwrap :is(.mapbtn, .maptile, .lzoom, .mapmsg)')
      return {
        cut: n.scrollWidth > n.clientWidth,
        noteHit: rect('.mapwrap .mapbtn').some((b) => hit(b, n.getBoundingClientRect())),
        nameHit: names.some((a, i) => ctl.some((b) => hit(a, b)) || names.some((b, j) => j > i && hit(a, b))),
        names: names.length,
      }
    })
    expect(r).toMatchObject({ cut: false, noteHit: false, nameHit: false })
    expect(r.names).toBeGreaterThan(0)
  }
})

test.describe('#75 log in', () => {
  test.use({ storageState: { cookies: [], origins: [] } })
  test('the email box has the cursor and the email keyboard (AUTH-008)', async ({ page }) => {
    await page.setViewportSize(PHONE)
    await page.goto('/login')
    await expect(page).toHaveTitle('Log in · Zeta Comps')
    const email = page.getByLabel('Email')
    await expect(email).toBeFocused()
    await expect(email).toHaveAttribute('inputmode', 'email')
    await expectNoSidewaysScroll(page)
  })
})

test.describe.serial('a deal made by Mark sold', { tag: '@write' }, () => {
  test('#77 #78 #88 it is tagged, opens its listing in the app and locks what follows the listing', async ({ page, request, baseURL }) => {
    const headers = { origin: baseURL! }
    const boot = await (await request.get('/api/bootstrap')).json()
    const place = boot.locations.find((l: { name: string }) => l.name === 'Xavier Estates')
    const type = boot.types.find((t: { name: string }) => t.name === 'Residential lot')
    const made = await request.post('/api/listings', {
      headers,
      data: { mode: 'Sale', typeId: type.id, placeId: place.id, propertyDetails: 'B77 L78', pin: '8.48930, 124.66200', area: '100', price: '3000000', title: 'QA sold lot', agreementType: 'Non-exclusive', publish: true },
    })
    expect(made.ok(), await made.text()).toBe(true)
    const l = (await made.json()).listing
    const sold = await request.post(`/api/listings/${l.id}/close`, { headers, data: { version: l.version, price: 3000000, date: l.dateListed } })
    expect(sold.ok(), await sold.text()).toBe(true)
    const deal = (await sold.json()).deal

    await page.setViewportSize(LAPTOP)
    await page.goto(`/deals?open=${deal.id}`)
    const panel = page.locator('#dealPanel')
    await expect(panel.locator('.dpcap')).toHaveText('No photos on the listing')
    await expect(panel.getByRole('button', { name: `From listing ${l.code}` })).toBeVisible()
    await expect(panel.locator('a.extlink')).toHaveCount(0)
    await expect(page.locator(`.drow[data-id="${deal.id}"] .ztag`)).toHaveText('Zeta listing')

    await page.locator('#dpEdit').click()
    await expect(page.locator('#aSub')).toContainText(`This deal came from listing ${l.code}.`)
    // Locked, and grey so it shows: the same as each other, and not the same as a box that can be changed.
    const open = await css(page, '#aNote', 'background-color')
    const grey = await css(page, '#aType', 'background-color')
    expect(grey).not.toBe(open)
    for (const id of ['#aPin', '#aLoc', '#aType', '#aArea']) {
      await expect(page.locator(id)).toBeDisabled()
      await expect(page.locator(id)).toHaveCSS('background-color', grey)
    }
    await expect(page.getByRole('button', { name: 'Delete deal' })).toHaveCount(0)
    const refused = await request.patch(`/api/deals/${deal.id}`, { headers, data: { version: deal.version, changes: { area: '101' } } })
    expect(refused.status()).toBe(422)
    expect((await refused.json()).error.field).toBe('area')
    // What can change still saves.
    await page.locator('#aNote').fill('QA note')
    await page.locator('#aSave').click()
    await expect(page.locator('#toast')).toContainText('Deal updated')

    await page.goto(`/deals?open=${deal.id}`)
    await panel.getByRole('button', { name: l.code, exact: true }).click()
    await expect(page.locator('#listingPanel')).toHaveAttribute('data-id', String(l.id))

    // #88: the Undo toast leaves the map's zoom box free.
    await page.goto(`/deals?open=${deal.id}`)
    await page.locator('#dpMore').click()
    await page.locator('#dpDelete').click()
    await page.getByRole('dialog', { name: 'Delete this deal?' }).getByRole('button', { name: 'Delete deal' }).click()
    await expect(page.locator('#toast')).toContainText('Deal deleted')
    const z = (await page.getByRole('button', { name: 'Zoom out' }).boundingBox())!
    expect(await onTop(page, z.x + z.width / 2, z.y + z.height / 2, '.lzoom')).toBe(true)
    const t = (await page.locator('#toast').boundingBox())!
    expect(t.x >= z.x + z.width || t.x + t.width <= z.x || t.y >= z.y + z.height || t.y + t.height <= z.y).toBe(true)
    await request.delete(`/api/listings/${l.id}`, { headers })
  })
})
