import { expect, test, type APIRequestContext, type Page } from './fixtures'

import { expectNoSidewaysScroll } from './helpers'
import { ADMIN_STATE } from './users'

// The stepped listing form (v2 PRD 06b, L7a) on the sample data. Saves (@write) run once in the
// writes project and delete what they add, or put back what they change.
test.use({ storageState: ADMIN_STATE })

const toast = (page: Page) => page.locator('#toast')
const XAVIER_PIN = '8.48960, 124.66180'

type Boot = { listings: { id: number; code: string; status: string; propertyDetails: string | null; price: number | null; version: number; title: string | null; typeId: number; placeId: number }[]; types: { id: number; name: string }[] }
const boot = async (r: APIRequestContext): Promise<Boot> => (await r.get('/api/bootstrap')).json()
const byDetails = async (r: APIRequestContext, d: string) => (await boot(r)).listings.find((l) => l.propertyDetails === d)!

async function openNew(page: Page) {
  await page.goto('/listings/new')
  await expect(page.locator('#lfq-1')).toBeVisible()
}
async function pickType(page: Page, name: string) {
  await page.locator('.lftile', { hasText: name }).first().click()
}
async function fillWhere(page: Page, details: string) {
  await page.locator('#lfs-2').click()
  await page.locator('#lfPin').fill(XAVIER_PIN)
  await expect(page.locator('#lfPlace')).toHaveValue('Xavier Estates')
  await page.locator('#lfDetails').fill(details)
}

// ---------- read-only ----------

test('every step is reachable from the step list; marks show after a visit (LF-001, LF-002)', async ({ page }) => {
  await openNew(page)
  await expect(page.locator('h1')).toHaveText('Add a listing')
  await expect(page.locator('#lfBack')).toHaveCount(0)
  await page.locator('#lfs-5').click()
  await expect(page.locator('#lfq-5')).toBeFocused()
  await expect(page.locator('#lfq-5')).toHaveText('Set the price')
  await page.locator('#lfs-2').click()
  await page.locator('#lfNext').click()
  await expect(page.locator('#lfq-3')).toBeFocused()
  await expect(page.locator('#lfs-2 .num')).toHaveText('!')
  await expect(page.locator('#lfs-2')).toContainText('Add map pin and subdivision or area')
  await expect(page.locator('#lfs-2')).toHaveAccessibleName('Step 2, Where it is, still needs map pin, subdivision or area')
  await expect(page.locator('#lfs-1 .num.done')).toBeVisible()
  await expectNoSidewaysScroll(page)
})

test('the pin picks the nearest place; a subdivision locks its barangay (LF-010, LF-014, LF-015)', async ({ page, request }) => {
  const active = await byDetails(request, 'Blk 12 Lot 3')
  await openNew(page)
  await page.locator('#lfs-2').click()
  await page.locator('#lfPin').fill(XAVIER_PIN)
  await expect(page.locator('#lfPlace')).toHaveValue('Xavier Estates')
  await expect(page.locator('#lfPlaceHint')).toHaveText('suggested from the pin, change it if wrong')
  await expect(page.locator('#lfBrgy')).toBeDisabled()
  await expect(page.locator('.lfhint', { hasText: 'from the subdivision, Cagayan de Oro City' })).toBeVisible()
  await page.locator('#lfDetails').fill('B12 L3')
  await expect(page.locator('.lfdup')).toContainText(active.code)
})

test('step 3 shows the fields of the type; counters step through their choices (06b §6, 04 §13)', async ({ page }) => {
  await openNew(page)
  await pickType(page, 'Residential lot')
  await page.locator('#lfs-3').click()
  await expect(page.locator('#lfArea')).toBeVisible()
  await expect(page.locator('#lfFront')).toBeVisible()
  await expect(page.locator('[data-ctr="beds"]')).toHaveCount(0)
  await page.locator('#lfs-1').click()
  await pickType(page, 'Condo unit')
  await page.locator('#lfs-3').click()
  await expect(page.locator('#lfFront')).toHaveCount(0)
  await expect(page.locator('#lfFloor')).toBeVisible()
  const beds = page.locator('[data-ctr="beds"]')
  await expect(beds.locator('.val')).toHaveText('Not set')
  await beds.getByRole('button', { name: 'More bedrooms' }).click()
  await expect(beds.locator('.val')).toHaveText('1')
  await beds.getByRole('button', { name: 'Fewer bedrooms' }).click()
  await expect(beds.locator('.val')).toHaveText('Studio')
  await beds.getByRole('button', { name: 'Fewer bedrooms' }).click()
  await expect(beds.locator('.val')).toHaveText('Not set')
  await expect(beds.getByRole('button', { name: 'More bedrooms' })).toBeFocused()
})

test('Enter in a one-line box moves on; rentals take a fixed commission (LF-004, LF-042)', async ({ page }) => {
  await openNew(page)
  await page.locator('#lfs-4').click()
  await page.locator('#lfTitle').fill('Corner lot')
  await page.locator('#lfTitle').press('Enter')
  await expect(page.locator('#lfq-5')).toBeFocused()
  await page.locator('#lfs-6').click()
  await page.locator('#lfComm').fill('5')
  await page.locator('#lfs-1').click()
  await page.getByRole('radio', { name: 'For rent' }).click()
  await page.locator('#lfs-6').click()
  await expect(page.locator('#lfq-6')).toContainText('Owner and agreement')
  await expect(page.getByRole('radio', { name: 'Rate (%)' })).toHaveCount(0)
  await expect(page.locator('label[for="lfComm"]')).toHaveText('Commission, fixed amount (₱)')
  await expect(page.locator('#lfComm')).toHaveValue('')
})

test('leaving with typing asks first (LF-050)', async ({ page }) => {
  await openNew(page)
  await page.locator('#lfs-4').click()
  await page.locator('#lfTitle').fill('Something typed')
  await page.locator('nav.tabs').getByRole('link', { name: 'Closed deals' }).click()
  await expect(page.locator('#confirmT')).toHaveText('Discard this listing?')
  await page.locator('#confirmDlg').getByRole('button', { name: 'Cancel' }).click()
  await expect(page).toHaveURL(/\/listings\/new$/)
  await expect(page.locator('#lfTitle')).toHaveValue('Something typed')
  await page.locator('#lfCancel').click()
  await page.locator('#confirmDlg .btn.danger').click()
  await expect(page).toHaveURL(/\/listings$/)
})

test('Edit a published listing: marks at once, Save changes on every step (LF-003, LF-005)', async ({ page, request }) => {
  const l = await byDetails(request, 'Blk 12 Lot 3')
  await page.goto(`/listings/${l.id}/edit`)
  await expect(page.locator('h1')).toHaveText(`Edit ${l.code}`)
  await expect(page.locator('#lfSave')).toBeVisible()
  await expect(page.locator('#lfSaveExit')).toHaveCount(0)
  await page.locator('#lfs-3').click()
  await expect(page.locator('#lfNext')).toBeVisible()
  await expect(page.locator('#lfSave')).toHaveText('Save changes')
  await expect(page.locator('#lfs-2 .num.done')).toBeVisible()
})

test('a Fix link opens Edit on the field (LST-064)', async ({ page, request }) => {
  const draft = (await boot(request)).listings.find((l) => l.status === 'Draft')!
  await page.goto(`/listings/${draft.id}/edit?focus=price`)
  await expect(page.locator('#lfPrice')).toBeFocused()
  await expect(page.locator('#lfq-5')).toBeVisible()
})

test('the home page and the brand open Listings', async ({ page }) => {
  await page.goto('/')
  await expect(page).toHaveURL(/\/listings$/)
  await page.goto('/deals')
  await page.locator('.brand').click()
  await expect(page).toHaveURL(/\/listings$/)
})

// ---------- writes ----------

test.describe.serial('saving', { tag: '@write' }, () => {
  const origin = (baseURL: string | undefined) => ({ origin: baseURL! })

  test('Save and exit makes a draft with only a type and a place (LF-030)', async ({ page, baseURL }) => {
    await openNew(page)
    await fillWhere(page, '')
    await page.locator('#lfSaveExit').click()
    await expect(toast(page)).toHaveText(/^Draft saved: ZTP\d+, Xavier Estates$/)
    await expect(page).toHaveURL(/\/listings$/)
    await expect(page.locator('#ltab-drafts')).toHaveAttribute('aria-selected', 'true')
    await expect(page.locator('#listingPanel')).toBeVisible()
    const id = Number(await page.locator('#listingPanel').getAttribute('data-id'))
    await page.locator('#lpt-history').click()
    await expect(page.locator('.lphist')).toContainText('Draft created')
    await page.request.delete(`/api/listings/${id}`, { headers: origin(baseURL) })
  })

  test('Publish stops at the first missing must-have, on its step (LF-031)', async ({ page }) => {
    await openNew(page)
    await fillWhere(page, '')
    await page.locator('#lfs-7').click()
    await page.locator('#lfPublish').click()
    await expect(page.locator('#lfq-2')).toBeVisible()
    await expect(page.locator('#lfe-details')).toHaveText('Enter the property details, such as the block and lot.')
    await expect(page.locator('#lfDetails')).toBeFocused()
  })

  test('a complete listing publishes once, even on a double click (LF-044, 06b §11.5)', async ({ page, baseURL, request }) => {
    const before = (await boot(request)).listings.length
    await openNew(page)
    await pickType(page, 'Residential lot')
    await fillWhere(page, 'Blk 99 Lot 1')
    await page.locator('#lfs-3').click()
    await page.locator('#lfArea').fill('300')
    await page.locator('#lfs-4').click()
    await page.locator('#lfTitle').fill('E2E lot in Xavier Estates')
    await page.locator('#lfs-5').click()
    await page.locator('#lfPrice').fill('9000000')
    await page.locator('#lfs-6').click()
    await page.locator('#lfAgType').getByRole('radio', { name: 'Non-exclusive' }).click()
    await page.locator('#lfs-7').click()
    await expect(page.locator('#lfReady')).toHaveText('Ready to publish')
    await page.locator('#lfPublish').dblclick()
    await expect(toast(page)).toHaveText(/^Listing published: ZTP\d+, Xavier Estates$/)
    const after = await boot(request)
    expect(after.listings.length).toBe(before + 1)
    const l = after.listings.find((x) => x.propertyDetails === 'Blk 99 Lot 1')!
    expect(l.status).toBe('Active')
    await page.request.delete(`/api/listings/${l.id}`, { headers: origin(baseURL) })
  })

  test('publishing a property already listed asks once (LF-039)', async ({ page, baseURL, request }) => {
    await openNew(page)
    await pickType(page, 'Residential lot')
    await fillWhere(page, 'B12 L3')
    await page.locator('#lfs-3').click()
    await page.locator('#lfArea').fill('300')
    await page.locator('#lfs-4').click()
    await page.locator('#lfTitle').fill('Second listing for the same lot')
    await page.locator('#lfs-5').click()
    await page.locator('#lfPrice').fill('9500000')
    await page.locator('#lfs-6').click()
    await page.locator('#lfAgType').getByRole('radio', { name: 'Non-exclusive' }).click()
    await page.locator('#lfs-7').click()
    await page.locator('#lfPublish').click()
    await expect(page.locator('#confirmT')).toHaveText('This property may already be listed')
    await page.locator('#confirmDlg .btn.danger').click()
    await expect(toast(page)).toHaveText(/^Listing published/)
    const dup = (await boot(request)).listings.find((x) => x.title === 'Second listing for the same lot')!
    await page.request.delete(`/api/listings/${dup.id}`, { headers: origin(baseURL) })
  })

  test('a draft with unsaved edits: Publish, then Publish anyway, publishes it (issue #79)', async ({ page, baseURL, request }) => {
    const b = await boot(request)
    const twin = b.listings.find((x) => x.propertyDetails === 'Blk 12 Lot 3')!
    const made = await request.post('/api/listings', {
      headers: origin(baseURL),
      data: { mode: 'Sale', typeId: twin.typeId, placeId: twin.placeId, propertyDetails: 'B12 L3', pin: '8.48930, 124.66200', area: '300', price: '9500000', title: 'Draft twin', agreementType: 'Non-exclusive', publish: false },
    })
    expect(made.ok()).toBe(true)
    const draft = (await made.json()).listing
    await page.goto(`/listings/${draft.id}/edit`)
    await page.locator('#lfs-4').click()
    await page.locator('#lfTitle').fill('Draft twin, edited')
    await page.locator('#lfs-7').click()
    await page.locator('#lfPublish').click()
    await expect(page.locator('#confirmT')).toHaveText('This property may already be listed')
    await page.locator('#confirmDlg .btn.danger').click()
    await expect(toast(page)).toHaveText(/^Listing published/)
    const now = (await (await request.get(`/api/listings/${draft.id}`)).json()).listing
    expect([now.status, now.title]).toEqual(['Active', 'Draft twin, edited'])
    await request.delete(`/api/listings/${draft.id}`, { headers: origin(baseURL) })
  })

  test('a price change writes History; Save changes keeps the status (LF-041)', async ({ page, baseURL, request }) => {
    const l = await byDetails(request, 'Blk 3 Lot 21')
    await page.goto(`/listings/${l.id}/edit?focus=price`)
    await expect(page.locator('#lfPrice')).toBeFocused()
    await page.locator('#lfPrice').fill('12500000')
    await page.locator('#lfSave').click()
    await expect(toast(page)).toHaveText(`Listing updated: ${l.code}, Pueblo de Oro`)
    await page.locator('#lpt-history').click()
    await expect(page.locator('.lphist li').first()).toContainText('Price changed from ₱12,800,000 to ₱12,500,000')
    const now = await byDetails(request, 'Blk 3 Lot 21')
    expect(now.status).toBe(l.status)
    await page.request.patch(`/api/listings/${l.id}`, { headers: origin(baseURL), data: { version: now.version, changes: { price: '12,800,000' } } })
  })

  test('someone else saved first: the conflict dialog, then Save anyway (LF-037)', async ({ page, baseURL, request }) => {
    const l = await byDetails(request, 'Blk 30 Lot 1')
    await page.goto(`/listings/${l.id}/edit`)
    await page.locator('#lfs-4').click()
    await page.locator('#lfDesc').fill('Edited in the form')
    const other = await request.patch(`/api/listings/${l.id}`, { headers: origin(baseURL), data: { version: l.version, changes: { teamNotes: 'Someone else' } } })
    expect(other.ok()).toBe(true)
    await page.locator('#lfSave').click()
    await expect(page.locator('#confirmT')).toHaveText('Someone else changed this listing')
    await page.locator('#confirmDlg .btn.danger').click()
    await expect(toast(page)).toHaveText(/^Listing updated/)
    const now = (await (await request.get(`/api/listings/${l.id}`)).json()).listing
    expect(now.description).toBe('Edited in the form')
    expect(now.teamNotes).toBe('Someone else')
    await request.patch(`/api/listings/${l.id}`, { headers: origin(baseURL), data: { version: now.version, changes: { description: null, teamNotes: null } } })
  })
})
