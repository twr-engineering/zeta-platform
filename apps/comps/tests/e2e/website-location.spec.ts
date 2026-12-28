import type { APIRequestContext, Page } from '@playwright/test'

import { expect, test } from './fixtures'
import { expectNoSidewaysScroll } from './helpers'
import { ADMIN_STATE } from './users'

// Issue #120 part A: what the website shows of a location, words that give it away, the suggested
// title, and what a draft still needs. Tests that save (@write) delete what they add.
test.use({ storageState: ADMIN_STATE })

const PIN = '8.48960, 124.66180'
type L = { id: number; code: string; propertyDetails: string | null; version: number; typeId: number; placeId: number }
type Boot = { listings: L[]; types: { id: number; name: string }[]; locations: { id: number; name: string; kind: string }[] }
const boot = async (r: APIRequestContext): Promise<Boot> => (await r.get('/api/bootstrap')).json()

async function openNew(page: Page) {
  await page.goto('/listings/new')
  await expect(page.locator('#lfq-1')).toBeVisible()
}
/** A step puts the cursor on its heading one frame after it opens; typing sooner would go to the heading. */
async function toStep(page: Page, n: number) {
  await page.locator(`#lfs-${n}`).click()
  await expect(page.locator(`#lfq-${n}`)).toBeFocused()
}
async function where(page: Page) {
  await toStep(page, 2)
  await page.locator('#lfPin').fill(PIN)
  await expect(page.locator('#lfPlace')).toHaveValue('Xavier Estates')
}

test('step 2: area only to start with, a circle in the preview, and a pin for the exact spot (A1)', async ({ page }) => {
  await openNew(page)
  await toStep(page, 2)
  await expect(page.locator('#lfWebArea')).toBeChecked()
  await expect(page.locator('.lfwebno')).toHaveText('Add the map pin to see this.')
  await where(page)
  await expect(page.locator('#lfWebCap')).toHaveText('Area only')
  await expect(page.locator('#lfWebMap path.webarea')).toBeVisible()
  await page.locator('#lfWebExact').check()
  await expect(page.locator('#lfWebCap')).toHaveText('Exact spot')
  await expect(page.locator('#lfWebMap path.webspot')).toBeVisible()
  await expect(page.locator('#lfWebMap path.webarea')).toHaveCount(0)
  await toStep(page, 7)
  await expect(page.locator('#lfWebRow')).toContainText('Exact spot')
  await page.locator('#lfWebChg').click()
  await expect(page.locator('#lfWebExact')).toBeFocused()
  await expectNoSidewaysScroll(page)
})

test('words that give the spot away show beside the label, and nothing moves (A2)', async ({ page }) => {
  await openNew(page)
  await toStep(page, 4)
  const title = page.locator('#lfTitle')
  await title.fill('Corner lot')
  const before = await title.boundingBox()
  const desc = await page.locator('#lfDesc').boundingBox()
  await title.fill('Corner lot, Blk 12 Lot 3')
  const narrow = (page.viewportSize()?.width ?? 1440) <= 560
  await expect(page.locator(narrow ? '#lfTitleLeak .lfnarrow' : '#lfTitleLeak .lfwide')).toBeVisible()
  await expect(page.locator('#lfTitleLeak b')).toHaveText('Blk 12 Lot 3')
  expect(await title.boundingBox()).toEqual(before)
  expect(await page.locator('#lfDesc').boundingBox()).toEqual(desc)
  await expectNoSidewaysScroll(page)
  // It is on Review too, with its own link.
  await toStep(page, 7)
  const line = page.locator('.lpattn .item', { hasText: 'Title may give away the exact location' })
  await expect(line).toContainText('Edit title')
  await line.click()
  await expect(title).toBeFocused()
  await title.fill('House and lot 3 bedrooms, lot 300 sqm')
  await expect(page.locator('#lfTitleLeak')).toBeEmpty()
  // The exact spot is on the website anyway.
  await title.fill('Corner lot, Blk 12 Lot 3')
  await expect(page.locator('#lfTitleLeak b')).toBeVisible()
  await toStep(page, 2)
  await page.locator('#lfWebExact').check()
  await toStep(page, 4)
  await expect(page.locator('#lfTitleLeak')).toBeEmpty()
})

test('suggests a title from the details typed, and leaves a typed one alone (A2)', async ({ page }) => {
  await openNew(page)
  await page.locator('.lftile', { hasText: 'Residential lot' }).first().click()
  await where(page)
  await toStep(page, 4)
  await expect(page.locator('#lfSug')).toContainText('Suggested: Residential lot for sale in Xavier Estates')
  await page.locator('#lfSugUse').click()
  await expect(page.locator('#lfTitle')).toHaveValue('Residential lot for sale in Xavier Estates')
  await expect(page.locator('#lfTitle')).toBeFocused()
  await expect(page.locator('#lfSug')).toBeHidden()
  // The facts change: the used suggestion may be replaced.
  await toStep(page, 3)
  await page.locator('#lfRidge').check()
  await toStep(page, 4)
  await expect(page.locator('#lfSug')).toContainText('Ridge-view residential lot for sale in Xavier Estates')
  await page.locator('#lfTitle').fill('My own words')
  await expect(page.locator('#lfSug')).toBeHidden()
})

test('Review opens with what was just typed, so its links do not move under the cursor (A4)', async ({ page }) => {
  await openNew(page)
  await toStep(page, 4)
  // In one go, faster than the 250 ms after which the marks catch up with typing.
  const needs = await page.evaluate(async () => {
    const el = document.getElementById('lfTitle') as HTMLInputElement
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, 'Corner lot, Blk 12 Lot 3')
    el.dispatchEvent(new Event('input', { bubbles: true }))
    document.getElementById('lfs-7')!.click()
    await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)))
    return [...document.querySelectorAll('#lfStill li span')].map((x) => x.textContent)
  })
  expect(needs).toContain('Map pin')
  expect(needs).not.toContain('Title')
})

test('publish stops at step 6 without an agreement type (A3)', async ({ page }) => {
  await openNew(page)
  await page.locator('.lftile', { hasText: 'Residential lot' }).first().click()
  await where(page)
  await page.locator('#lfDetails').fill('B910 L1')
  await toStep(page, 3)
  await page.locator('#lfArea').fill('300')
  await toStep(page, 4)
  await page.locator('#lfTitle').fill('Ridge-view lot')
  await toStep(page, 5)
  await page.locator('#lfPrice').fill('9000000')
  await toStep(page, 7)
  await expect(page.locator('#lfStill li')).toHaveCount(1)
  await expect(page.locator('#lfStill').getByRole('button', { name: 'Choose agreement type' })).toHaveText('Choose')
  await page.locator('#lfPublish').click()
  await expect(page.locator('#lfq-6')).toBeVisible()
  await expect(page.locator('#lfe-agreementType')).toHaveText('Choose the agreement type, Exclusive or Non-exclusive.')
  await expect(page.locator('#lfAgType [role="radio"]').first()).toBeFocused()
  await page.locator('#lfAgType').getByRole('radio', { name: 'Non-exclusive' }).click()
  await expect(page.locator('#lfe-agreementType')).toHaveCount(0)
  await toStep(page, 7)
  await expect(page.locator('#lfReady')).toHaveText('Ready to publish')
})

test.describe('with saves', { tag: '@write' }, () => {
  const made: number[] = []
  test.afterEach(async ({ request, baseURL }) => {
    for (const id of made.splice(0)) await request.delete(`/api/listings/${id}`, { headers: { origin: baseURL! } })
  })
  const draft = async (request: APIRequestContext, baseURL: string | undefined, data: Record<string, unknown>) => {
    const res = await request.post('/api/listings', { headers: { origin: baseURL! }, data: { mode: 'Sale', publish: false, ...data } })
    expect(res.ok()).toBe(true)
    const l = (await res.json()).listing as L
    made.push(l.id)
    return l
  }

  test('a draft condo lists what it needs in its panel, the same as on Review (A4)', async ({ page, request, baseURL }) => {
    const b = await boot(request)
    const condo = b.types.find((t) => t.name === 'Condo unit')!.id
    const place = b.locations.find((x) => x.name === 'Xavier Estates')!.id
    const l = await draft(request, baseURL, { typeId: condo, placeId: place, pin: PIN, area: '45', title: 'Condo in a test', agreementType: 'Exclusive' })
    await page.goto(`/listings?open=${l.id}`)
    const list = page.locator('#lpNeeds')
    await expect(list.locator('h3')).toHaveText('Still needed to publish')
    await expect(list.locator('li span')).toHaveText(['Unit number', 'Asking price'])
    await expect(page.locator('.lpkv > div', { hasText: 'Website location' })).toContainText('Area only')
    await list.getByRole('button', { name: 'Add asking price' }).click()
    await expect(page.locator('#lfPrice')).toBeFocused()
    await toStep(page, 7)
    await expect(page.locator('#lfStill li span')).toHaveText(['Unit number', 'Asking price'])
    await toStep(page, 5)
    await page.locator('#lfPrice').fill('5000000')
    await toStep(page, 2)
    await page.locator('#lfDetails').fill('14B')
    await page.locator('#lfSaveExit').click()
    await expect(page.locator('#listingPanel')).toBeVisible()
    await expect(page.locator('#lpNeeds')).toHaveCount(0)
  })

  test('a condo outside subdivisions is not asked for a unit number (A4)', async ({ page, request, baseURL }) => {
    const b = await boot(request)
    const condo = b.types.find((t) => t.name === 'Condo unit')!.id
    const zone = b.locations.find((x) => x.kind === 'Zone')!.id
    const l = await draft(request, baseURL, { typeId: condo, placeId: zone })
    await page.goto(`/listings?open=${l.id}`)
    await expect(page.locator('#lpNeeds li span')).toHaveText(['Map pin', 'Barangay', 'Floor area', 'Title', 'Asking price', 'Agreement type'])
  })

  test('changing it writes History, and the panel says it (A1)', async ({ page, request, baseURL }) => {
    const twin = (await boot(request)).listings.find((x) => x.propertyDetails === 'Blk 12 Lot 3')!
    const l = await draft(request, baseURL, { typeId: twin.typeId, placeId: twin.placeId, pin: PIN, title: 'Corner lot, Blk 9 Lot 9' })
    await page.goto(`/listings/${l.id}/edit?focus=webExact`)
    await expect(page.locator('#lfWebArea')).toBeFocused()
    await page.locator('#lfWebExact').check()
    await page.locator('#lfSaveExit').click()
    await expect(page.locator('.lpkv > div', { hasText: 'Website location' })).toContainText('Exact spot')
    await page.locator('#lpt-history').click()
    await expect(page.locator('.lphist li').first()).toContainText('Exact spot shown on the website')
  })
})
