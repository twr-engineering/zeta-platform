import sharp from 'sharp'

import { expect, test, type Page } from './fixtures'

import { storageReady } from './helpers'
import { ADMIN_STATE } from './users'

// A photo the browser already has is not downloaded again, and a tab left open gets new links
// before its old ones run out.
test.use({ storageState: ADMIN_STATE })
test.beforeEach(async ({ request, baseURL }) => {
  test.skip(!(await storageReady(request, baseURL!)), 'file storage is not set up on this server')
})

type L = { id: number; version: number; propertyDetails: string | null; coverPhoto: { url: string } | null }
const PERIOD = 6 * 3600_000
const isPhoto = (url: string) => /\/w(400|1200)\.webp/.test(url)

test.describe.serial('photo links', { tag: '@write' }, () => {
  let id = 0

  const listing = async (page: Page) => ((await (await page.request.get(`/api/listings/${id}`)).json()) as { listing: L; photos: { id: number }[] })
  const patch = async (page: Page, origin: string, photos: unknown) => {
    const { listing: l } = await listing(page)
    const res = await page.request.patch(`/api/listings/${id}`, { headers: { origin }, data: { version: l.version, changes: { photos } } })
    expect(res.ok()).toBe(true)
  }
  const upload = async (page: Page, origin: string, color: string) => {
    const body = await sharp({ create: { width: 900, height: 600, channels: 3, background: color } }).jpeg().toBuffer()
    const start = await (await page.request.post('/api/uploads', { headers: { origin }, data: { kind: 'photo', fileName: 'a.jpg', bytes: body.length } })).json()
    expect((await page.request.put(start.uploadUrl, { data: body, headers: { 'content-type': 'application/octet-stream' } })).ok()).toBe(true)
    expect((await page.request.post(`/api/uploads/${start.uploadId}/confirm`, { headers: { origin } })).ok()).toBe(true)
    return start.uploadId as string
  }

  test.beforeEach(async ({ page, baseURL }) => {
    const boot = await (await page.request.get('/api/bootstrap')).json()
    id = (boot.listings as L[]).find((l) => l.propertyDetails === 'Blk 12 Lot 3')!.id
    await patch(page, baseURL!, { order: [await upload(page, baseURL!, '#c00'), await upload(page, baseURL!, '#0c0')] })
  })
  test.afterEach(async ({ page, baseURL }) => {
    await patch(page, baseURL!, { order: [], remove: (await listing(page)).photos.map((p) => p.id) })
  })

  test('a reload downloads no photo again', async ({ page, context }) => {
    // Never across the change of period, when one new download is right.
    const left = PERIOD - (Date.now() % PERIOD)
    if (left < 15_000) await page.waitForTimeout(left + 500)
    // The tile stub is a route, and a route turns the browser's cache off.
    await context.unrouteAll()
    const cdp = await context.newCDPSession(page)
    await cdp.send('Network.enable')
    await cdp.send('Network.setBlockedURLs', { urls: ['*tile.openstreetmap.org*', '*api.maptiler.com*'] })
    const asked = new Set<string>()
    const cached = new Set<string>()
    cdp.on('Network.requestWillBeSent', (e) => void (isPhoto(e.request.url) && asked.add(e.requestId)))
    cdp.on('Network.requestServedFromCache', (e) => void cached.add(e.requestId))
    cdp.on('Network.responseReceived', (e) => void (e.response.fromDiskCache && cached.add(e.requestId)))
    const shown = () => expect.poll(() => page.locator(`.lcard[data-id="${id}"] img`).evaluate((i: HTMLImageElement) => i.complete && i.naturalWidth > 0)).toBe(true)

    await page.goto('/listings')
    await shown()
    expect([...asked].filter((r) => !cached.has(r)).length).toBeGreaterThan(0)
    asked.clear()
    await page.reload()
    await shown()
    expect(asked.size).toBeGreaterThan(0)
    expect([...asked].filter((r) => !cached.has(r))).toEqual([])
  })

  /** Moves the server's time on by one period, as the browser sees it; its new photo links end in "#new". */
  const nextPeriod = async (page: Page) => {
    const move = (iso: string, by: number) => new Date(Date.parse(iso) + by).toISOString()
    const marked = (l: L) => (l.coverPhoto ? { ...l, coverPhoto: { ...l.coverPhoto, url: `${l.coverPhoto.url}#new` } } : l)
    const shift = async (r: import('@playwright/test').Route) => {
      // The server refuses a cursor from the future: give it back its own time.
      const url = new URL(r.request().url())
      const since = url.searchParams.get('since')
      if (since && Date.parse(since) > Date.now() + 60_000) url.searchParams.set('since', move(since, -PERIOD))
      const res = await r.fetch({ url: url.href })
      const body = await res.json()
      await r.fulfill({ response: res, json: { ...body, listings: body.listings.map(marked), cursor: move(body.cursor, PERIOD) } })
    }
    await page.route(/\/api\/sync/, shift)
    await page.route(/\/api\/bootstrap/, shift)
  }

  test('a tab left open: covers and the open panel get new links, with filters and panel kept', async ({ page }) => {
    await page.goto('/listings')
    await page.locator('#lSort').selectOption({ index: 1 })
    await page.locator(`.lcard[data-id="${id}"]`).click()
    await expect(page.locator('.lpthumbs img')).toHaveCount(2)
    await page.getByRole('button', { name: 'Photo 2', exact: true }).click()
    const sort = await page.locator('#lSort').inputValue()
    await nextPeriod(page)
    // The panel's first try fails in passing: its old photos stay, and it asks again by itself.
    let tries = 0
    await page.route(new RegExp(`/api/listings/${id}$`), async (r) => {
      if (++tries === 1) return r.abort()
      const res = await r.fetch()
      const body = await res.json()
      for (const p of body.photos) for (const w of [400, 1200, 2000]) p.urls[w] += '#new'
      await r.fulfill({ response: res, json: body })
    })
    let boots = 0
    let syncs = 0
    page.on('request', (r) => void (/\/api\/bootstrap/.test(r.url()) && boots++))
    page.on('requestfinished', (r) => void (/\/api\/sync/.test(r.url()) && syncs++))
    const src = (sel: string) => page.locator(sel).first().getAttribute('src')
    await page.clock.install()
    await page.evaluate(() => window.dispatchEvent(new Event('focus')))
    await expect.poll(() => src(`.lcard[data-id="${id}"] img`)).toMatch(/#new$/)
    await expect.poll(() => tries).toBe(1)
    await expect(page.locator('.lpthumbs img')).toHaveCount(2)
    await expect
      .poll(async () => {
        await page.clock.runFor(31_000)
        return src('.lpmainph img')
      })
      .toMatch(/#new$/)
    await expect(page.locator('.lpcount')).toHaveText('2 of 2')
    await expect(page.locator('#lSort')).toHaveValue(sort)
    // Once is enough: later ticks, still in that period, load nothing more.
    for (let k = 0; k < 2; k++) {
      const before = syncs
      await page.evaluate(() => window.dispatchEvent(new Event('focus')))
      await expect.poll(() => syncs).toBeGreaterThan(before)
      await page.waitForTimeout(300)
    }
    expect(boots).toBe(1)
  })

  test('a form left open: new links for saved photos and new uploads; order, uploads and typing kept', async ({ page }) => {
    await page.goto(`/listings/${id}/edit`)
    await page.locator('#lfs-4').click()
    const chooser = page.waitForEvent('filechooser')
    await page.locator('#lfAddPhotos').click()
    await (await chooser).setFiles({ name: 'c.jpg', mimeType: 'image/jpeg', buffer: await sharp({ create: { width: 40, height: 30, channels: 3, background: '#00c' } }).jpeg().toBuffer() })
    const tiles = page.locator('.lfphoto:not(.addtile)')
    await expect(tiles.locator('img')).toHaveCount(3)
    await page.getByRole('button', { name: 'Photo 3 options' }).click()
    await page.getByRole('menuitem', { name: 'Make cover photo' }).click()
    const keys = () => tiles.evaluateAll((els) => els.map((e) => e.getAttribute('data-key')))
    const before = await keys()

    // The new links carry a mark, so they can be told from the old ones.
    await nextPeriod(page)
    await page.route(/\/photos\/links$/, async (r) => {
      const res = await r.fetch()
      const body = await res.json()
      for (const p of body.photos) p.urls['400'] += '#new'
      await r.fulfill({ response: res, json: body })
    })
    await page.route(/\/confirm$/, async (r) => {
      const res = await r.fetch()
      const body = await res.json()
      await r.fulfill({ response: res, json: { ...body, previewUrl: `${body.previewUrl}#new` } })
    })
    await page.evaluate(() => window.dispatchEvent(new Event('focus')))
    await expect.poll(() => tiles.locator('img').evaluateAll((els) => els.filter((e) => (e as HTMLImageElement).src.endsWith('#new')).length)).toBe(3)
    expect(await keys()).toEqual(before)
    await expect(tiles.first().locator('.lfcover')).toHaveText('Cover')
    // Still unsaved work: leaving asks first.
    await page.locator('#lfCancel').click()
    await expect(page.locator('#confirmT')).toHaveText('Discard your changes?')
    await page.locator('#confirmDlg .btn.danger').click()
    await expect(page).toHaveURL(/\/listings$/)
  })
})
