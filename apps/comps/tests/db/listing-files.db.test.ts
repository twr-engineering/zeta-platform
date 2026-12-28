import { execSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

import config from '@payload-config'
import { getPayload, type Payload } from 'payload'
import sharp from 'sharp'
import type { User } from '@zeta/cms-config/types'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { isFail, txSql, type Ctx } from '@/lib/data'
import { attachDocuments, confirmUpload, documentLink, photoLinks, removeDocument, startUpload } from '@/lib/data-files'
import { PHOTO_PERIOD_SECONDS } from '@/lib/files'
import { createListing, getListing, loadListings, patchListing, trashListing, type ListingJSON } from '@/lib/data-listings'
import { purgeListings, runPurge } from '@/lib/purge'
import { ensureBuckets, listKeys, presignGet, storageConfigured } from '@/lib/storage'

// Listing files (v2 03 §8, 02 §4.3, §4.4, S15 H23/H24, 01 §12) against a local S3 store
// (MinIO, `.local/minio.sh`): T-SEC-UP-01..04, API-014, API-015, DATA-012, T-JOB-01 with files.
const ADMIN = { email: 'db-files-admin@example.test', password: 'db-test-password-1', name: 'Jong' }
let payload: Payload
let ctx: Ctx
let place = 0
let lot = 0

const ok = <T,>(out: T): Exclude<T, { error: unknown }> => {
  if (isFail(out)) throw new Error(JSON.stringify(out))
  return out as Exclude<T, { error: unknown }>
}

beforeAll(async () => {
  if (!storageConfigured()) throw new Error('Set STORAGE_S3_* (source .local/minio.sh) to run the file tests')
  await ensureBuckets()
  payload = await getPayload({ config })
  const found = await payload.find({ collection: 'users', where: { email: { equals: ADMIN.email } }, overrideAccess: true, limit: 1 })
  const user = (found.docs[0] ?? (await payload.create({ collection: 'users', data: { ...ADMIN, roles: ['comps-admin'] }, overrideAccess: true }))) as User
  ctx = { payload, user }
  execSync('node --import tsx scripts/seed-sample.ts --reset', {
    cwd: new URL('../..', import.meta.url).pathname,
    env: { ...process.env, ADMIN_EMAIL: ADMIN.email, APP_ENV: process.env.APP_ENV || 'test' },
    stdio: 'pipe',
  })
  await purgeListings(payload)
  const one = async (collection: 'comps-locations' | 'comps-property-types', name: string) =>
    (await payload.find({ collection, where: { name: { equals: name } }, overrideAccess: true, limit: 1 })).docs[0].id
  place = await one('comps-locations', 'Xavier Estates')
  lot = await one('comps-property-types', 'Residential lot')
}, 120_000)

afterAll(async () => {
  await purgeListings(payload, ctx.user.id)
})

/** Steps 1 to 3 of 03 §8.1, the way the browser does them. */
async function upload(kind: 'photo' | 'document', fileName: string, body: Buffer) {
  const start = ok(await startUpload(ctx, { kind, fileName, bytes: body.length, contentType: 'application/octet-stream' }))
  const put = await fetch(start.uploadUrl, { method: 'PUT', body: new Uint8Array(body) })
  expect(put.status).toBe(200)
  return { uploadId: start.uploadId, confirm: await confirmUpload(ctx, start.uploadId) }
}
const photo = async (name = 'lot.jpg', color = 120) => {
  const jpg = await sharp({ create: { width: 2400, height: 1600, channels: 3, background: { r: color, g: 90, b: 40 } } }).jpeg().toBuffer()
  const u = await upload('photo', name, jpg)
  ok(u.confirm)
  return u.uploadId
}

let n = 300
const listing = async (extra: Record<string, unknown> = {}): Promise<ListingJSON> =>
  ok(
    await createListing(ctx, {
      mode: 'Sale', typeId: lot, placeId: place, propertyDetails: `B${n++} L3`, pin: '8.48930, 124.66200', area: '300', price: '9,000,000',
      title: 'A lot with photos', agreementType: 'Non-exclusive', publish: true, confirmDuplicate: true, ...extra,
    }),
  ).listing

describe('uploads (03 §8.1)', () => {
  it('T-SEC-UP-01 / API-014: a 16 MB photo is refused before any link; a 21 MB document too', async () => {
    expect(await startUpload(ctx, { kind: 'photo', fileName: 'big.jpg', bytes: 16_000_000 })).toEqual({ error: 'too_large', message: 'big.jpg is over 15 MB. Try a smaller copy.' })
    expect(await startUpload(ctx, { kind: 'document', fileName: 'C:\\scans\\title.pdf', bytes: 21_000_000 })).toEqual({ error: 'too_large', message: 'title.pdf is over 20 MB. Try a smaller copy.' })
    expect(await startUpload(ctx, { kind: 'video' as never, fileName: 'a', bytes: 1 })).toEqual({ error: 'bad_request' })
  })

  it('the signed upload link takes only the declared size', async () => {
    const start = ok(await startUpload(ctx, { kind: 'document', fileName: 'a.txt', bytes: 10 }))
    expect((await fetch(start.uploadUrl, { method: 'PUT', body: 'more than ten bytes' })).status).toBe(403)
    expect(await confirmUpload(ctx, start.uploadId)).toEqual({ error: 'validation', message: 'That file did not finish uploading. Try again.' })
  })

  it('T-SEC-UP-04: a photo gets three WebP sizes and loses its location data; the raw upload is gone', async () => {
    const withGps = await sharp({ create: { width: 3000, height: 2000, channels: 3, background: { r: 10, g: 200, b: 90 } } })
      .withExif({ IFD0: { Make: 'PhoneCo', Model: 'X1' }, IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '8/1 29/1 0/1', GPSLongitudeRef: 'E', GPSLongitude: '124/1 39/1 0/1' } })
      .jpeg()
      .toBuffer()
    expect((await sharp(withGps).metadata()).exif).toBeDefined()
    const u = await upload('photo', 'gps.jpg', withGps)
    const c = ok(u.confirm)
    expect(c).toMatchObject({ uploadId: u.uploadId, kind: 'photo', fileName: 'gps.jpg', bytes: withGps.length })
    const preview = await fetch(c.previewUrl!)
    expect(preview.status).toBe(200)
    const meta = await sharp(Buffer.from(await preview.arrayBuffer())).metadata()
    expect([meta.format, meta.width, meta.exif]).toEqual(['webp', 400, undefined])
    const keys = await listKeys('photos', `photos/${u.uploadId}/`)
    expect(keys.sort()).toEqual([`photos/${u.uploadId}/original.jpg`, `photos/${u.uploadId}/w1200.webp`, `photos/${u.uploadId}/w2000.webp`, `photos/${u.uploadId}/w400.webp`])
    const original = await fetch(await presignGet('photos', `photos/${u.uploadId}/original.jpg`, { expiresIn: 60 }))
    const om = await sharp(Buffer.from(await original.arrayBuffer())).metadata()
    expect([om.width, om.height, om.exif]).toEqual([3000, 2000, undefined])
    expect(await listKeys('photos', `uploads/${u.uploadId}`)).toEqual([])
    // Confirming again answers the same.
    expect(ok(await confirmUpload(ctx, u.uploadId))).toMatchObject({ uploadId: u.uploadId, kind: 'photo' })
  })

  it('T-SEC-UP-02: a PDF renamed .jpg is refused as a photo; HEIC is read', async () => {
    const pdf = Buffer.from('%PDF-1.7\n1 0 obj << >> endobj\ntrailer << >>\n%%EOF\n')
    expect((await upload('photo', 'house.jpg', pdf)).confirm).toEqual({ error: 'validation', message: 'house.jpg is not a photo the app can read. Use a JPG, PNG, WebP or HEIC file.' })
    const heic = await upload('photo', 'IMG_0001.HEIC', readFileSync(new URL('../fixtures/sample.heic', import.meta.url)))
    const c = ok(heic.confirm)
    const meta = await sharp(Buffer.from(await (await fetch(c.previewUrl!)).arrayBuffer())).metadata()
    expect([meta.format, meta.width]).toEqual(['webp', 400])
    expect(await listKeys('photos', `photos/${heic.uploadId}/original.jpg`)).toHaveLength(1)
  })

  it('unknown upload ids answer 404', async () => {
    expect(await confirmUpload(ctx, 'not-a-uuid')).toEqual({ error: 'not_found' })
    expect(await confirmUpload(ctx, '00000000-0000-4000-8000-000000000000')).toEqual({ error: 'not_found' })
  })
})

describe('photos on a listing (03 §5, DATA-012)', () => {
  it('a save claims photos in order; an edit reorders, removes and adds; the cover is signed', async () => {
    const [a, b, c] = [await photo('a.jpg', 10), await photo('b.jpg', 60), await photo('c.jpg', 110)]
    const l = await listing({ photos: { order: [a, b, c] } })
    const got = ok(await getListing(ctx, l.id))
    expect(got.listing.photoCount).toBe(3)
    expect(got.photos.map((p) => p.position)).toEqual([0, 1, 2])
    expect(Object.keys(got.photos[0].urls)).toEqual(['400', '1200', '2000'])
    expect(got.photos[0].width).toBe(2400)
    expect(got.listing.coverPhoto?.id).toBe(got.photos[0].id)
    expect((await fetch(got.listing.coverPhoto!.url)).status).toBe(200)
    const [pa, pb, pc] = got.photos.map((p) => p.id)

    // The claimed upload cannot be used twice.
    const again = await listing({ photos: { order: [a] } }).catch((e: Error) => e.message)
    expect(again).toContain('That upload has expired. Add the file again.')

    // Reverse, drop b, add d in second place: positions swap through the parked rows.
    const d = await photo('d.jpg', 200)
    const out = ok(await patchListing(ctx, l.id, { version: got.listing.version, changes: { photos: { order: [pc, d, pa], remove: [pb] } } }))
    expect(out.history).toEqual([])
    const after = ok(await getListing(ctx, l.id))
    expect(after.photos.map((p) => p.id)).toEqual([pc, after.photos[1].id, pa])
    expect(after.photos.map((p) => p.position)).toEqual([0, 1, 2])
    expect(after.listing.coverPhoto?.id).toBe(pc)
    expect(ok(await photoLinks(ctx, l.id)).photos.map((p) => p.id)).toEqual(after.photos.map((p) => p.id))
    // The bootstrap list carries the same cover.
    expect((await loadListings(ctx)).find((x) => x.id === l.id)?.coverPhoto?.id).toBe(pc)
  })

  it('a photo link stays the same between loads, lets the browser keep the picture, and dies at its stated end', async () => {
    const id = await photo('keep.jpg')
    const l = await listing({ photos: { order: [id] } })
    // Never across the change of period.
    const left = PHOTO_PERIOD_SECONDS * 1000 - (Date.now() % (PHOTO_PERIOD_SECONDS * 1000))
    if (left < 10_000) await new Promise((r) => setTimeout(r, left + 100))
    const cover = async () => (await loadListings(ctx)).find((x) => x.id === l.id)!.coverPhoto!.url
    const first = await cover()
    await new Promise((r) => setTimeout(r, 1100)) // signing times are whole seconds
    expect(await cover()).toBe(first)
    const got = ok(await photoLinks(ctx, l.id))
    expect(got.photos[0].urls[400]).toBe(await cover())
    const res = await fetch(first)
    expect(res.status).toBe(200)
    expect(res.headers.get('cache-control')).toBe('private, max-age=21600, immutable')
    const q = new URL(got.photos[0].urls[400]).searchParams
    const signed = Date.parse(q.get('X-Amz-Date')!.replace(/^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z$/, '$1-$2-$3T$4:$5:$6Z'))
    expect(Date.parse(got.expiresAt)).toBe(signed + Number(q.get('X-Amz-Expires')) * 1000)
    expect(Date.parse(got.expiresAt) - Date.now()).toBeGreaterThan(5.9 * 3600_000)
    // Past 12 hours the store refuses it.
    const old = await presignGet('photos', `photos/${id}/w400.webp`, { expiresIn: 12 * 3600, signingDate: new Date(Date.now() - 12 * 3600_000 - 60_000) })
    expect((await fetch(old)).status).toBe(403)
  })

  it('DATA-012: more than 20 photos are refused; a photo of another listing too', async () => {
    const fake = Array.from({ length: 21 }, (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`)
    const l = await listing()
    expect(await patchListing(ctx, l.id, { version: l.version, changes: { photos: { order: fake } } })).toEqual({ error: 'validation', message: 'A listing can have up to 20 photos.', field: 'photos' })
    const other = await listing({ photos: { order: [await photo()] } })
    const theirs = ok(await getListing(ctx, other.id)).photos[0].id
    expect(await patchListing(ctx, l.id, { version: l.version, changes: { photos: { order: [theirs] } } })).toMatchObject({ error: 'validation', field: 'photos' })
    expect(await patchListing(ctx, l.id, { version: l.version, changes: { photos: { order: ['nope'] } } as never })).toEqual({ error: 'bad_request' })
  })
})

describe('documents (03 §8.2, S15 H23/H24)', () => {
  it('T-SEC-UP-03 / API-015: an .html document is kept, downloads as octet-stream attachment, and its link dies after 5 minutes', async () => {
    const l = await listing()
    const html = await upload('document', 'notes.html', Buffer.from('<!doctype html><script>alert(1)</script>'))
    expect(ok(html.confirm)).toEqual({ uploadId: html.uploadId, kind: 'document', fileName: 'notes.html', bytes: 40 })
    const pdf = await upload('document', 'title.pdf', Buffer.from('%PDF-1.7\n%%EOF\n'))
    ok(pdf.confirm)
    const out = ok(await attachDocuments(ctx, l.id, { version: l.version, add: [{ uploadId: html.uploadId, slot: 'other' }, { uploadId: pdf.uploadId, slot: 'title' }] }))
    expect(out.history.map((h) => [h.kind, h.text])).toEqual([['files', 'Uploaded 2 files']])
    expect(out.documents.map((d) => [d.slot, d.fileName, d.bytes])).toEqual([['other', 'notes.html', 40], ['title', 'title.pdf', 15]])
    expect(out.listing.documentSlots).toMatchObject({ title: 1, other: 1 })
    expect(out.listing.version).toBeGreaterThan(l.version)

    const htmlDoc = out.documents.find((d) => d.fileName === 'notes.html')!
    const link = ok(await documentLink(ctx, l.id, htmlDoc.id))
    const res = await fetch(link.url)
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toBe('application/octet-stream')
    expect(res.headers.get('content-disposition')).toContain('attachment; filename="notes.html"')
    const pdfRes = await fetch(ok(await documentLink(ctx, l.id, out.documents.find((d) => d.fileName === 'title.pdf')!.id)).url)
    expect(pdfRes.headers.get('content-type')).toBe('application/pdf')
    // API-015: a link signed 6 minutes ago is refused by the store.
    const storageKey = String((await txSql(payload, {}, `select "storage_key" from "cms"."comps_listing_documents" where "id" = ${htmlDoc.id}`))[0].storage_key)
    const old = await presignGet('documents', storageKey, { expiresIn: 300, signingDate: new Date(Date.now() - 6 * 60_000) })
    expect((await fetch(old)).status).toBe(403)

    // H24, and a stale version is a conflict.
    expect(await removeDocument(ctx, l.id, htmlDoc.id, l.version)).toMatchObject({ error: 'version_conflict' })
    const removed = ok(await removeDocument(ctx, l.id, htmlDoc.id, out.listing.version))
    expect(removed.history.map((h) => h.text)).toEqual(['Removed notes.html'])
    expect(removed.documents.map((d) => d.fileName)).toEqual(['title.pdf'])
    expect(await documentLink(ctx, l.id, htmlDoc.id)).toEqual({ error: 'not_found' })
    expect(await removeDocument(ctx, l.id, htmlDoc.id, removed.listing.version)).toEqual({ error: 'not_found' })
  })

  it('T-SM-19: documents added and removed in an edit write H23 and H24 with the listing', async () => {
    const one = await upload('document', 'agreement.pdf', Buffer.from('%PDF-1.4 agreement'))
    const l = await listing({ documents: { add: [{ uploadId: one.uploadId, slot: 'agreement' }] } })
    const docs = ok(await getListing(ctx, l.id)).documents
    expect(docs.map((d) => d.slot)).toEqual(['agreement'])
    const two = await upload('document', 'sketch.png', await sharp({ create: { width: 4, height: 4, channels: 3, background: '#fff' } }).png().toBuffer())
    const out = ok(await patchListing(ctx, l.id, { version: l.version, changes: { price: '9,100,000', documents: { add: [{ uploadId: two.uploadId, slot: 'plan' }], remove: [docs[0].id] } } }))
    expect(out.history.map((h) => h.text)).toEqual(['Price changed from ₱9,000,000 to ₱9,100,000', 'Uploaded sketch.png', 'Removed agreement.pdf'])
    expect(out.listing.status).toBe('Active')
    expect(out.listing.documentSlots).toMatchObject({ agreement: 0, plan: 1 })
  })
})

describe('purge with files (T-JOB-01, 01 §12)', () => {
  it('removes listings deleted over 30 days ago with their files, and uploads never claimed in 24 hours; safe twice', async () => {
    const p = await photo('old.jpg')
    const docUp = await upload('document', 'old.pdf', Buffer.from('%PDF-1.4 old'))
    const l = await listing({ photos: { order: [p] }, documents: { add: [{ uploadId: docUp.uploadId, slot: 'title' }] } })
    const stray = await photo('stray.jpg')
    const pending = ok(await startUpload(ctx, { kind: 'document', fileName: 'never.pdf', bytes: 5 }))
    await fetch(pending.uploadUrl, { method: 'PUT', body: '12345' })
    ok(await trashListing(ctx, l.id))
    await txSql(payload, {}, `update "cms"."comps_listings" set "deleted_at" = now() - interval '31 days' where "id" = ${l.id}`)
    await txSql(payload, {}, `update "cms"."comps_uploads" set "created_at" = now() - interval '25 hours' where "pending_key" in ('uploads/${stray}', 'uploads/${pending.uploadId}')`)
    expect(await listKeys('photos', `photos/${p}/`)).toHaveLength(4)

    const first = await runPurge(payload)
    expect(first.listings).toBe(1)
    expect(first.uploads).toBeGreaterThanOrEqual(2)
    expect(await listKeys('photos', `photos/${p}/`)).toEqual([])
    expect(await listKeys('photos', `photos/${stray}/`)).toEqual([])
    expect(await listKeys('documents', `uploads/${docUp.uploadId}`)).toEqual([])
    expect(await listKeys('documents', `uploads/${pending.uploadId}`)).toEqual([])
    expect((await payload.find({ collection: 'comps-listings', where: { id: { equals: l.id } }, trash: true, overrideAccess: true })).docs).toHaveLength(0)

    const second = await runPurge(payload)
    expect([second.listings, second.photos, second.documents, second.uploads, second.files]).toEqual([0, 0, 0, 0, 0])
  })
})

describe('rate limit (SEC-007)', () => {
  it('the 61st upload link in a minute is refused', async () => {
    await txSql(payload, {}, `delete from "cms"."comps_uploads" where "created_by_id" = ${ctx.user.id}`)
    for (let i = 0; i < 60; i++) ok(await startUpload(ctx, { kind: 'document', fileName: `f${i}.txt`, bytes: 3 }))
    expect(await startUpload(ctx, { kind: 'document', fileName: 'one-more.txt', bytes: 3 })).toMatchObject({ error: 'rate_limited' })
    await txSql(payload, {}, `delete from "cms"."comps_uploads" where "created_by_id" = ${ctx.user.id}`)
  })
})
