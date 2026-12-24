import sharp from 'sharp'

import { expect, test, type APIRequestContext, type Page } from './fixtures'

import { storageReady } from './helpers'
import { ADMIN_STATE } from './users'

// Photos (step 4) and documents (step 6) in the listing form (v2 PRD 06b §7.1, §9; L7b), through
// the real upload flow (MinIO locally). Uploads are only kept when the form is saved.
test.use({ storageState: ADMIN_STATE })
test.beforeEach(async ({ request, baseURL }) => {
  test.skip(!(await storageReady(request, baseURL!)), 'file storage is not set up on this server')
})

const toast = (page: Page) => page.locator('#toast')
const jpeg = (color: string) => sharp({ create: { width: 40, height: 30, channels: 3, background: color } }).jpeg().toBuffer()
const photo = async (name: string, color: string) => ({ name, mimeType: 'image/jpeg', buffer: await jpeg(color) })
const byDetails = async (r: APIRequestContext, d: string) => ((await (await r.get('/api/bootstrap')).json()).listings as { id: number; code: string; version: number; propertyDetails: string | null }[]).find((l) => l.propertyDetails === d)!

async function addPhotos(page: Page, files: { name: string; mimeType: string; buffer: Buffer }[]) {
  const chooser = page.waitForEvent('filechooser')
  await page.locator('#lfAddPhotos').click()
  await (await chooser).setFiles(files)
}

test('photos: add, cover badge, menu moves, remove all; Cancel keeps nothing (06b §7.1)', async ({ page, request }) => {
  const l = await byDetails(request, 'Blk 12 Lot 3')
  await page.goto(`/listings/${l.id}/edit`)
  await page.locator('#lfs-4').click()
  await expect(page.locator('.lfdrop')).toContainText('Drag photos here')
  await addPhotos(page, [await photo('a.jpg', '#c00'), await photo('b.jpg', '#0c0'), await photo('c.jpg', '#00c')])
  const tiles = page.locator('.lfphoto:not(.addtile)')
  await expect(tiles).toHaveCount(3)
  // The three real uploads: the first ones on a new GitHub runner can take longer than the usual 5 seconds.
  await expect(tiles.locator('img')).toHaveCount(3, { timeout: 15_000 })
  await expect(tiles.first().locator('.lfcover')).toHaveText('Cover')
  await expect(page.locator('#lfPhotos')).toContainText('3 photos. Drag to reorder; the first one is the cover.')
  await page.getByRole('button', { name: 'Photo 3 options' }).click()
  await expect(page.getByRole('menuitem')).toHaveText(['Make cover photo', 'Move earlier', 'Remove photo'])
  await page.getByRole('menuitem', { name: 'Make cover photo' }).click()
  await expect(toast(page)).toHaveText('Cover photo changed')
  await page.getByRole('button', { name: 'Photo 1 options' }).click()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('menu')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Photo 1 options' })).toBeFocused()
  await page.locator('#lfRemoveAll').click()
  await expect(page.locator('.lfdrop')).toBeVisible()
  await page.locator('#lfCancel').click()
  await expect(page).toHaveURL(/\/listings$/)
})

test('an unreadable photo is refused with its message (06b §7.1)', async ({ page }) => {
  await page.goto('/listings/new')
  await page.locator('#lfs-4').click()
  await addPhotos(page, [{ name: 'notes.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('not a photo at all') }])
  await expect(toast(page)).toHaveText('notes.jpg is not a photo the app can read. Use a JPG, PNG, WebP or HEIC file.')
  await expect(page.locator('.lfphoto.fail')).toHaveCount(1)
})

test.describe.serial('saving files', { tag: '@write' }, () => {
  test('photos and an agreement attach when the listing is saved (06b §11.3)', async ({ page, request, baseURL }) => {
    const l = await byDetails(request, 'Blk 30 Lot 1')
    await page.goto(`/listings/${l.id}/edit`)
    await page.locator('#lfs-4').click()
    await addPhotos(page, [await photo('front.jpg', '#c00'), await photo('back.jpg', '#0c0')])
    await expect(page.locator('.lfphoto img')).toHaveCount(2)
    await page.locator('#lfs-6').click()
    const slot = page.locator('#lfDocs li[data-slot="agreement"]')
    const chooser = page.waitForEvent('filechooser')
    await slot.getByRole('button', { name: 'Upload Listing agreement' }).click()
    await (await chooser).setFiles({ name: 'ats.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n% ats\n') })
    await expect(toast(page)).toHaveText('Added ats.pdf')
    await expect(slot.locator('.ldwarn')).toHaveCount(0)
    await expect(page.locator('#lfs-6 .num')).not.toHaveText('!')
    await page.locator('#lfSave').click()
    await expect(toast(page)).toHaveText(new RegExp(`^Listing updated: ${l.code}`))
    const got = await (await request.get(`/api/listings/${l.id}`)).json()
    expect(got.photos).toHaveLength(2)
    expect(got.documents.map((d: { fileName: string; slot: string }) => [d.fileName, d.slot])).toEqual([['ats.pdf', 'agreement']])
    await expect(page.locator('.lcard.sel img')).toBeVisible()

    // Put back what the sample had: no photos, no documents.
    await page.goto(`/listings/${l.id}/edit`)
    await page.locator('#lfs-4').click()
    await page.locator('#lfRemoveAll').click()
    await page.locator('#lfs-6').click()
    await page.getByRole('button', { name: 'Remove ats.pdf' }).click()
    await expect(page.locator('#confirmT')).toHaveText('Remove this file?')
    await page.locator('#confirmDlg .btn.danger').click()
    await page.locator('#lfSave').click()
    await expect(toast(page)).toHaveText(new RegExp(`^Listing updated: ${l.code}`))
    const after = await (await request.get(`/api/listings/${l.id}`, { headers: { origin: baseURL! } })).json()
    expect(after.photos).toHaveLength(0)
    expect(after.documents).toHaveLength(0)
  })
})
