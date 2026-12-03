import { expect, test, type Page } from './fixtures'

import { expectNoSidewaysScroll, storageReady } from './helpers'
import { ADMIN_STATE } from './users'

// Listings screen, side panel and status dialogs (v2 PRD 06a, L6a), on the sample listings that
// seed:sample makes (one or more in every status). Writes (@write) run once in the writes
// project and put back what they change, or make changes the next global setup undoes.
test.use({ storageState: ADMIN_STATE })

const toast = (page: Page) => page.locator('#toast')
const card = (page: Page, text: string) => page.locator('.lcard', { hasText: text })
const panel = (page: Page) => page.locator('#listingPanel')

async function open(page: Page) {
  await page.goto('/listings')
  await expect(page.locator('.lcard').first()).toBeVisible()
}
async function openPanel(page: Page, tab: string, text: string) {
  await page.locator(`#ltab-${tab}`).click()
  await card(page, text).click()
  await expect(panel(page)).toBeVisible()
}

// ---------- read-only ----------

test('opens on Active with counts; arrows move between tabs (LST-001, LST-003, LST-004)', async ({ page }) => {
  await open(page)
  await expect(page.locator('h1')).toHaveText('Listings')
  await expect(page.locator('#ltab-active')).toHaveAttribute('aria-selected', 'true')
  await expect(page.locator('#ltab-active .n')).toHaveText('3')
  await expect(page.locator('#ltab-all .n')).toHaveText('8')
  await expect(page.locator('#ltab-attention .n')).toHaveClass(/red/)
  await expect(page.locator('#lCount')).toHaveText('3 listings')
  await expect(page.locator('#lSub')).toHaveText('Showing active.')
  await page.locator('#ltab-active').focus()
  await page.keyboard.press('ArrowLeft')
  await expect(page.locator('#ltab-all')).toBeFocused()
  await expect(page.locator('#ltab-all')).toHaveAttribute('aria-selected', 'true')
  await expect(page.locator('#lSub')).toHaveText('Every status.')
  await page.keyboard.press('ArrowRight')
  await expect(page.locator('#ltab-active')).toBeFocused()
  await expectNoSidewaysScroll(page)
})

test('search, "/" and Escape (LST-010, LST-015, 06a §2)', async ({ page }) => {
  await open(page)
  await page.locator('.lcard').first().focus()
  await page.keyboard.press('/')
  await expect(page.locator('#lq')).toBeFocused()
  await page.keyboard.type('blk 12 lot 3')
  await expect(page.locator('#lCount')).toHaveText('1 listing found')
  await expect(page.locator('.lcard')).toHaveCount(1)
  await expect(page.locator('#ltab-active .n')).toHaveText('1')
  await page.keyboard.press('Escape')
  await expect(page.locator('#lq')).toHaveValue('')
  await expect(page.locator('#lCount')).toHaveText('3 listings')
  await page.locator('#lq').fill('( [ \\ *')
  await expect(page.locator('#lEmpty')).toContainText('No matches')
  await page.locator('#lEmpty').getByRole('button', { name: 'Clear filters' }).click()
  await expect(page.locator('#lq')).toHaveValue('')
})

test('price picker: typed amounts, bad amounts, mode change (LST-022 to LST-025)', async ({ page }) => {
  await open(page)
  await page.locator('#lMode').selectOption('Sale')
  await page.locator('#lPrice').click()
  await expect(page.locator('#lPricePop')).toBeVisible()
  await page.locator('#lPrMin').fill('8')
  await page.locator('#lPrMin').press('Enter')
  await expect(page.locator('#lPrice')).toHaveText('₱8M and up')
  await expect(page.locator('#lPrShow')).toHaveText('Show 2 listings')
  await page.locator('#lPrMax').fill('abc')
  await page.locator('#lPrMax').press('Tab')
  await expect(page.locator('.lprhint')).toHaveText('Use a number like 8M.')
  await expect(page.locator('.lprhint')).toHaveClass(/bad/)
  await expect(page.locator('#lPrice')).toHaveText('₱8M and up')
  await page.keyboard.press('Escape')
  await expect(page.locator('#lPricePop')).toHaveCount(0)
  await expect(page.locator('#lPrice')).toBeFocused()
  await page.locator('#lMode').selectOption('Rent')
  await expect(page.locator('#lPrice')).toHaveText('Any price')
  await page.locator('#lClear').click()
  await expect(page.locator('#lMode')).toHaveValue('')
})

test('Filters sheet shows the listing filters (LST-032, 06a §4)', async ({ page }) => {
  await open(page)
  await page.locator('#lMore').click()
  const sheet = page.locator('#filterDlg')
  await expect(sheet).toBeVisible()
  for (const k of ['ag', 'pur', 'recent']) await expect(sheet.locator(`[data-fk="${k}"]`).first()).toBeVisible()
  await expect(sheet.locator('[data-fk="fin"]')).toHaveCount(0)
  await sheet.locator('[data-fk="ag"][data-v="Exclusive"]').click()
  await expect(sheet.locator('#fDone')).toHaveText('Show 1 listing')
  await sheet.locator('#fClose').click()
  await expect(page.locator('#lMore')).toHaveAccessibleName('Filters, 1 on')
  await expect(page.locator('.lcard')).toHaveCount(1)
})

test('panel opens with focus on ×, Escape returns to the card (LST-060, LST-061, LST-067)', async ({ page }) => {
  await open(page)
  await openPanel(page, 'reserved', 'Gran Europa')
  await expect(page.locator('#lpClose')).toBeFocused()
  await expect(card(page, 'Gran Europa')).toHaveClass(/sel/)
  await expect(page.locator('#lpMain')).toHaveText('Mark sold')
  await page.locator('#lpMore').click()
  await expect(page.locator('#lpMenu [role="menuitem"]')).toHaveText(['Back to active', 'Take off market', 'Delete listing'])
  await expect(page.locator('#lpActivate')).toBeFocused()
  await page.keyboard.press('ArrowUp')
  await expect(page.locator('#lpDelete')).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(page.locator('#lpMenu')).toHaveCount(0)
  await expect(page.locator('#lpMore')).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(panel(page)).toHaveCount(0)
  await expect(card(page, 'Gran Europa')).toBeFocused()
})

test('panel tabs, History and the foot per status (06a §7.3, §7.4)', async ({ page }) => {
  await open(page)
  await openPanel(page, 'active', 'Blk 12 Lot 3')
  await expect(page.locator('#lpTitle')).toContainText('Xavier Estates')
  await expect(page.locator('.lpkv dt', { hasText: 'Lot area' })).toBeVisible()
  await expect(page.locator('.lpkv dt', { hasText: 'Frontage' })).toHaveCount(0)
  await page.locator('#lpt-overview').focus()
  await page.keyboard.press('ArrowLeft')
  await expect(page.locator('#lpt-history')).toHaveAttribute('aria-selected', 'true')
  await expect(page.locator('.lphist')).toContainText('Listed at ₱9,500,000')
  await page.keyboard.press('ArrowRight')
  await expect(page.locator('#lpt-overview')).toHaveAttribute('aria-selected', 'true')
  await page.locator('#lpt-agreement').click()
  await expect(page.locator('.ldslots li')).toHaveCount(4)
  await expect(page.locator('.ldwarn')).toHaveText('Not attached yet')
  await page.locator('#lpClose').click()

  await openPanel(page, 'drafts', 'Teakwood')
  await expect(page.locator('#lpMain')).toHaveText('Publish')
  await expect(page.locator('#lpCopy')).toHaveCount(0)
  await page.locator('#lpClose').click()
  await openPanel(page, 'off', 'Blk 20 Lot 5')
  await expect(page.locator('#lpMain')).toHaveText('Put back on market')
  await expect(page.locator('#lpCopy')).toHaveCount(0)
  await page.locator('#lpClose').click()
  await openPanel(page, 'closed', 'Blk 1 Lot 4')
  await expect(page.locator('#lpMain')).toHaveText('Reopen')
  await expect(page.locator('#lpComps')).toContainText('Not in the comps, because the sold price is not known.')
})

test('Copy link copies the public link (LST-062)', async ({ page, context, browserName }) => {
  if (browserName === 'chromium') await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await open(page)
  await openPanel(page, 'active', 'Blk 12 Lot 3')
  const code = (await page.locator('#lpTitle').textContent())!.split(' · ')[0]
  await page.locator('#lpCopy').click()
  await expect(toast(page)).toContainText(`https://zetagroup.ph/r/${code}/`)
  if (browserName === 'chromium') {
    await expect(page.locator('#lpCopy')).toHaveText('Copied')
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(`https://zetagroup.ph/r/${code}/`)
  }
})

test('/listings?open={id} opens the panel (06a §7)', async ({ page }) => {
  const boot = await (await page.request.get('/api/bootstrap')).json()
  const off = boot.listings.find((l: { status: string }) => l.status === 'Off')
  await page.goto(`/listings?open=${off.id}`)
  await expect(panel(page)).toBeVisible()
  await expect(page.locator('#ltab-off')).toHaveAttribute('aria-selected', 'true')
  await expect(page).toHaveURL(/\/listings$/)
})

test('Open in the CMA carries the listing (LST-068)', async ({ page }) => {
  await open(page)
  await openPanel(page, 'active', 'Blk 12 Lot 3')
  const code = (await page.locator('#lpTitle').textContent())!.split(' · ')[0]
  await page.locator('#lpt-price').click()
  await page.locator('#lpCma').click()
  await expect(page).toHaveURL(/\/cma$/)
  await expect(toast(page)).toHaveText(`CMA filled in from ${code}`)
  await expect(page.locator('#sArea')).toHaveValue('300')
  await expect(page.locator('#sPin')).toHaveValue('8.48960, 124.66180')
})

test('phones: one column, no sideways scroll (06a §5, §6)', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await open(page)
  await expect(page.locator('#lq')).toHaveAttribute('placeholder', 'City, subdivision, code or seller')
  await expectNoSidewaysScroll(page)
  await card(page, 'Blk 12 Lot 3').click()
  await expect(panel(page)).toBeVisible()
  await expectNoSidewaysScroll(page)
})

// ---------- writes ----------

test.describe.serial('status actions', { tag: '@write' }, () => {
  test('reserve, then back to active, each with one History line (LST-091)', async ({ page }) => {
    await open(page)
    await openPanel(page, 'active', 'Blk 12 Lot 3')
    const code = (await page.locator('#lpTitle').textContent())!.split(' · ')[0]
    await page.locator('#lpMore').click()
    await page.locator('#lpReserve').click()
    await expect(toast(page)).toHaveText(`${code} marked reserved`)
    await expect(panel(page).locator('.pill').first()).toHaveText('Reserved')
    await expect(page.locator('#ltab-reserved .n')).toHaveText('2')
    await page.locator('#lpMore').click()
    await page.locator('#lpActivate').click()
    await expect(toast(page)).toHaveText(`${code} is active`)
    await page.locator('#lpt-history').click()
    await expect(page.locator('.lphist li').nth(0)).toContainText('Back to active')
    await expect(page.locator('.lphist li').nth(1)).toContainText('Marked reserved')
  })

  test('mark sold makes one closed deal; reopen removes it (LST-080, LST-084, LST-086)', async ({ page }) => {
    await open(page)
    await openPanel(page, 'active', 'Blk 12 Lot 3')
    const code = (await page.locator('#lpTitle').textContent())!.split(' · ')[0]
    await page.locator('#lpMain').click()
    const dlg = page.locator('#closeDlg')
    await expect(dlg.locator('#closeT')).toHaveText(`Mark ${code} as sold`)
    await expect(dlg.locator('#cdPrice')).toBeFocused()
    await dlg.locator('#cdPrice').fill('9200000')
    await dlg.locator('#cdSave').click()
    await expect(toast(page)).toHaveText(`${code} marked sold and added to the closed deals`)
    await expect(panel(page).locator('.pill').first()).toHaveText('Sold')
    await expect(page.locator('#lpComps')).toContainText('Added to the closed deals.')
    const boot = await (await page.request.get('/api/bootstrap')).json()
    const l = boot.listings.find((x: { code: string }) => x.code === code)
    expect(boot.deals.filter((d: { listingId: number | null }) => d.listingId === l.id)).toHaveLength(1)

    await page.locator('#lpMain').click()
    await expect(page.locator('#confirmT')).toHaveText(`Reopen ${code}?`)
    await page.locator('#confirmDlg .btn.danger').click()
    await expect(toast(page)).toHaveText(`${code} reopened`)
    await expect(panel(page).locator('.pill').first()).toHaveText('Active')
    const after = await (await page.request.get('/api/bootstrap')).json()
    expect(after.deals.filter((d: { listingId: number | null }) => d.listingId === l.id)).toHaveLength(0)
  })

  test('a rental is marked leased with no closed deal (LST-083)', async ({ page }) => {
    await open(page)
    await openPanel(page, 'active', 'Blk 30 Lot 1')
    const code = (await page.locator('#lpTitle').textContent())!.split(' · ')[0]
    await page.locator('#lpMain').click()
    await expect(page.locator('#closeT')).toHaveText(`Mark ${code} as leased`)
    await page.locator('#cdSave').click()
    await expect(page.locator('#cdErr')).toHaveText('Enter the monthly rent agreed.')
    await page.locator('#cdPrice').fill('35000')
    await expect(page.locator('#cdErr')).toHaveCount(0)
    await page.locator('#cdSave').click()
    await expect(toast(page)).toHaveText(`${code} marked leased`)
    await page.locator('#lpt-history').click()
    await expect(page.locator('.lphist li').first()).toContainText('Marked leased at ₱35,000 a month')
    await page.locator('#lpMain').click()
    await page.locator('#confirmDlg .btn.danger').click()
    await expect(toast(page)).toHaveText(`${code} reopened`)
  })

  test('take off the market, then put back (LST-088)', async ({ page }) => {
    await open(page)
    await openPanel(page, 'active', 'Blk 3 Lot 21')
    const code = (await page.locator('#lpTitle').textContent())!.split(' · ')[0]
    await page.locator('#lpMore').click()
    await page.locator('#lpOff').click()
    const dlg = page.locator('#offDlg')
    await expect(dlg.locator('input[value="Withdrawn by seller"]')).toBeChecked()
    await dlg.locator('#odSave').click()
    await expect(toast(page)).toHaveText(`${code} taken off the market`)
    await expect(page.locator('#lpMain')).toHaveText('Put back on market')
    await page.locator('#lpMain').click()
    await expect(toast(page)).toHaveText(`${code} is active`)
    await page.locator('#lpt-history').click()
    await expect(page.locator('.lphist li').first()).toContainText('Put back on the market')
  })

  test('delete with Undo (LST-089)', async ({ page }) => {
    await open(page)
    await openPanel(page, 'off', 'Blk 20 Lot 5')
    const code = (await page.locator('#lpTitle').textContent())!.split(' · ')[0]
    await page.locator('#lpMore').click()
    await page.locator('#lpDelete').click()
    await expect(page.locator('#confirmT')).toHaveText(`Delete ${code}?`)
    await page.locator('#confirmDlg .btn.danger').click()
    await expect(toast(page)).toContainText('Listing deleted')
    await expect(panel(page)).toHaveCount(0)
    await toast(page).getByRole('button', { name: 'Undo' }).click()
    await expect(toast(page)).toHaveText('Listing restored')
    await expect(panel(page)).toBeVisible()
    await expect(page.locator('#lpTitle')).toContainText(code)
  })

  test('documents: upload, open and remove (06a §8.7)', async ({ page, baseURL }) => {
    test.skip(!(await storageReady(page.request, baseURL!)), 'file storage is not set up on this server')
    await open(page)
    await openPanel(page, 'active', 'Blk 12 Lot 3')
    await page.locator('#lpt-agreement').click()
    const slot = page.locator('.ldslots li[data-slot="agreement"]')
    const chooser = page.waitForEvent('filechooser')
    await slot.locator('.ldup').click()
    await (await chooser).setFiles({ name: 'agreement.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n% test\n') })
    await expect(toast(page)).toHaveText('Uploaded agreement.pdf')
    await expect(slot.locator('.ldopen')).toHaveText('agreement.pdf')
    await expect(slot.locator('.ldwarn')).toHaveCount(0)
    await slot.getByRole('button', { name: 'Remove agreement.pdf' }).click()
    await expect(page.locator('#confirmT')).toHaveText('Remove this file?')
    await page.locator('#confirmDlg .btn.danger').click()
    await expect(toast(page)).toHaveText('Removed agreement.pdf')
    await expect(slot.locator('.ldwarn')).toHaveText('Not attached yet')
  })
})
