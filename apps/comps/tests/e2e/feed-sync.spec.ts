import { expect, test } from './fixtures'

import { ADMIN_STATE } from './users'

// The public listing feed (v2 PRD 03 §10, SEC-012 to SEC-014) and live data (03 §3 sync, §9).
// The feed key here is test-only: playwright.config.ts gives the test server its hash.
const KEY = 'e2e-public-feed-key-not-a-secret'
const auth = { authorization: `Bearer ${KEY}` }

// A deployment has no feed key until the website needs one (P39): the feed tests run on the local server.
const remote = !!process.env.E2E_BASE_URL

test.describe('public feed', () => {
  test.use({ storageState: ADMIN_STATE })
  test.skip(remote, 'no feed key on a deployment yet')
  test('needs its key; refuses unknown query keys and off-step prices', async ({ request }) => {
    expect((await request.get('/api/public/listings')).status()).toBe(403)
    expect((await request.get('/api/public/listings', { headers: { authorization: 'Bearer wrong-key-wrong-key' } })).status()).toBe(403)
    expect((await request.get('/api/public/listings?seller=x', { headers: auth })).status()).toBe(400)
    expect((await request.get('/api/public/listings?mode=Sale&maxPrice=12500001', { headers: auth })).status()).toBe(400)
  })

  test('only Active and Reserved listings, no team-only fields (SEC-012, SEC-014)', async ({ request }) => {
    const res = await request.get('/api/public/listings?limit=50', { headers: auth })
    expect(res.status()).toBe(200)
    expect(res.headers()['cache-control']).toBe('public, max-age=60')
    const etag = res.headers()['etag']
    expect(etag).toBeTruthy()
    const body = await res.json()
    const statuses = new Set(body.items.map((i: { status: string }) => i.status))
    expect([...statuses].every((s) => s === 'Active' || s === 'Reserved')).toBe(true)
    expect(body.items.length).toBe(4) // the sample's 3 Active and 1 Reserved
    const text = JSON.stringify(body)
    for (const banned of ['sellerName', 'teamNotes', 'agreementType', 'propertyDetails', 'Blk 12 Lot 3', 'commission', 'webMove', 'webExact']) expect(text).not.toContain(banned)
    // Saved listings show the area only: a circle, never the pin (issue #120 A1).
    const boot = await (await request.get('/api/bootstrap')).json()
    for (const i of body.items) {
      expect([i.locationExact, i.locationRadiusM]).toEqual([false, 300])
      const l = boot.listings.find((x: { code: string }) => x.code === i.code)
      expect([i.lat, i.lng]).not.toEqual([l.lat, l.lng])
    }
    const again = await request.get('/api/public/listings?limit=50', { headers: { ...auth, 'if-none-match': etag } })
    expect(again.status()).toBe(304)
    const one = body.items[0]
    const single = await request.get(`/api/public/listings/${one.code}`, { headers: auth })
    expect((await single.json()).code).toBe(one.code)
  })

  test('a sold listing is not in the feed (404)', async ({ request }) => {
    const boot = await (await request.get('/api/bootstrap')).json()
    const sold = boot.listings.find((l: { status: string }) => l.status === 'Closed')
    expect((await request.get(`/api/public/listings/${sold.code}`, { headers: auth })).status()).toBe(404)
  })
})

test.describe('price upon request', { tag: '@write' }, () => {
  test.use({ storageState: ADMIN_STATE })
  test.skip(remote, 'no feed key on a deployment yet')
  test('the hidden price never reaches the feed, with or without a price filter (SEC-013)', async ({ request, baseURL }) => {
    const boot = await (await request.get('/api/bootstrap')).json()
    const l = boot.listings.find((x: { propertyDetails: string }) => x.propertyDetails === 'Blk 12 Lot 3')
    const put = await request.patch(`/api/listings/${l.id}`, { headers: { origin: baseURL! }, data: { version: l.version, changes: { priceHidden: true } } })
    expect(put.ok()).toBe(true)
    try {
      for (const q of ['', '?mode=Sale&minPrice=8000000&maxPrice=10000000', `/${l.code}`]) {
        const raw = await (await request.get(`/api/public/listings${q}`, { headers: { authorization: `Bearer ${KEY}` } })).text()
        expect(raw).toContain(l.code)
        expect(raw).not.toContain('9500000')
        expect(raw).not.toContain('9,500,000')
      }
    } finally {
      const now = (await (await request.get(`/api/listings/${l.id}`)).json()).listing
      await request.patch(`/api/listings/${l.id}`, { headers: { origin: baseURL! }, data: { version: now.version, changes: { priceHidden: false } } })
    }
  })
})

test.describe('live data', { tag: '@write' }, () => {
  test.use({ storageState: ADMIN_STATE })
  test('a change by someone else reaches an open screen on the next sync (03 §3, §9)', async ({ page, request, baseURL }) => {
    await page.goto('/listings')
    await expect(page.locator('.lcard').first()).toBeVisible()
    await expect(page.locator('#ltab-reserved .n')).toHaveText('1')
    const boot = await (await request.get('/api/bootstrap')).json()
    const l = boot.listings.find((x: { propertyDetails: string }) => x.propertyDetails === 'Blk 12 Lot 3')
    const res = await request.post(`/api/listings/${l.id}/reserve`, { headers: { origin: baseURL! }, data: { version: l.version } })
    expect(res.ok()).toBe(true)
    try {
      // Focus is one of the sync triggers.
      await page.evaluate(() => window.dispatchEvent(new Event('focus')))
      await expect(page.locator('#ltab-reserved .n')).toHaveText('2')
      // Deleted elsewhere while its panel is open: the panel closes with the message.
      await page.locator('#ltab-reserved').click()
      await page.locator('.lcard', { hasText: 'Blk 12 Lot 3' }).click()
      await expect(page.locator('#listingPanel')).toBeVisible()
      expect((await request.delete(`/api/listings/${l.id}`, { headers: { origin: baseURL! } })).ok()).toBe(true)
      await page.evaluate(() => window.dispatchEvent(new Event('focus')))
      await expect(page.locator('#toast')).toHaveText('That listing was deleted by someone else.')
      await expect(page.locator('#listingPanel')).toHaveCount(0)
    } finally {
      await request.post(`/api/listings/${l.id}/restore`, { headers: { origin: baseURL! } })
      const now = (await (await request.get(`/api/listings/${l.id}`)).json()).listing
      await request.post(`/api/listings/${l.id}/activate`, { headers: { origin: baseURL! }, data: { version: now.version } })
    }
  })

  test('offline: the line shows under the top bar and goes when back online (01 §10)', async ({ page, context }) => {
    await page.goto('/listings')
    await expect(page.locator('.lcard').first()).toBeVisible()
    await context.setOffline(true)
    await expect(page.locator('#offlineLine')).toHaveText('You are offline. Changes cannot be saved until the connection is back.')
    await context.setOffline(false)
    await expect(page.locator('#offlineLine')).toHaveCount(0)
  })
})
