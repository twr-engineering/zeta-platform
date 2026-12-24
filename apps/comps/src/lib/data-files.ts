/**
 * Listing files on the Payload Local API (v2 03 §8, 02 §4.3, §4.4, S15 H23/H24): upload links,
 * the confirm step, claiming confirmed uploads into photos and documents (from a listing save or
 * the panel), document removal, and signed links. Rows live in `comps-uploads`,
 * `comps-listing-photos` and `comps-listing-documents`; bytes live in storage (`lib/storage.ts`).
 * Not `server-only`, so db tests can call it.
 */
import { randomUUID } from 'node:crypto'

import type { CompsUpload } from '@zeta/cms-config/types'

import { as, inTx, isFail, txSql, type Ctx, type Fail, type Req } from './data'
import {
  DOC_SLOTS,
  FILE_COPY,
  LINK_SECONDS,
  MAX_BYTES,
  MAX_PHOTOS,
  UPLOADS_PER_MINUTE,
  UPLOAD_TTL_MS,
  UUID,
  cleanFileName,
  downloadType,
  photoPeriod,
  photoType,
  sniff,
  uploadRequestOk,
  type DocSlot,
  type FileKind,
} from './files'
import { addHistory, lockListing, oneListing, type HistoryJSON, type ListingJSON } from './data-listings'
import { makePhoto, photoKeys, PHOTO_WIDTHS, type PhotoWidth } from './photos'
import { deleteKeys, getBytes, headSize, presignGet, presignPhoto, presignPut, putBytes, storageConfigured, type BucketKind } from './storage'

const bucket = (kind: FileKind): BucketKind => (kind === 'photo' ? 'photos' : 'documents')
const storageOff: Fail = { error: 'unavailable', message: FILE_COPY.storageOff }
const expiresIn = (seconds: number) => new Date(Date.now() + seconds * 1000).toISOString()

export type PhotoJSON = { id: number; position: number; width: number; height: number; urls: Record<PhotoWidth, string> }
export type DocumentJSON = { id: number; slot: DocSlot; fileName: string; bytes: number; uploadedOn: string }
type Variants = { original: string } & Record<`${PhotoWidth}`, string>

// ---------- POST /api/uploads ----------

export const UPLOAD_KEYS = ['kind', 'fileName', 'bytes', 'contentType'] as const

/**
 * Step 1 (03 §8.1): the size first (413), then a pending upload row and a signed PUT link valid
 * 10 minutes. At most 60 link requests a minute per account (SEC-007).
 */
export async function startUpload(ctx: Ctx, body: Partial<Record<(typeof UPLOAD_KEYS)[number], unknown>>): Promise<{ uploadId: string; uploadUrl: string; expiresAt: string } | Fail> {
  if (!uploadRequestOk(body)) return { error: 'bad_request' }
  const kind = body.kind as FileKind
  const fileName = cleanFileName(body.fileName as string)
  const bytes = body.bytes as number
  if (bytes > MAX_BYTES[kind]) return { error: 'too_large', message: FILE_COPY.tooLarge(fileName, kind) }
  if (!storageConfigured()) return storageOff
  const since = new Date(Date.now() - 60_000).toISOString()
  const recent = await ctx.payload.count({ collection: 'comps-uploads', where: { and: [{ createdBy: { equals: ctx.user.id } }, { createdAt: { greater_than: since } }] }, ...as(ctx) })
  if (recent.totalDocs >= UPLOADS_PER_MINUTE) return { error: 'rate_limited', message: 'Too many files at once. Wait a minute and try again.' }
  const uploadId = randomUUID()
  const pendingKey = `uploads/${uploadId}`
  await ctx.payload.create({
    collection: 'comps-uploads',
    data: {
      kind,
      fileName,
      bytes,
      contentType: typeof body.contentType === 'string' ? body.contentType : null,
      pendingKey,
      status: 'pending',
      expiresAt: new Date(Date.now() + UPLOAD_TTL_MS).toISOString(),
      createdBy: ctx.user.id,
    },
    depth: 0,
    ...as(ctx),
  })
  const uploadUrl = await presignPut(bucket(kind), pendingKey, { bytes, expiresIn: LINK_SECONDS.upload })
  return { uploadId, uploadUrl, expiresAt: expiresIn(LINK_SECONDS.upload) }
}

// ---------- POST /api/uploads/{uploadId}/confirm ----------

async function uploadRow(ctx: Ctx, req: Req | undefined, uploadId: string): Promise<CompsUpload | null> {
  if (!UUID.test(uploadId)) return null
  const res = await ctx.payload.find({ collection: 'comps-uploads', where: { pendingKey: { equals: `uploads/${uploadId}` } }, depth: 0, limit: 1, ...as(ctx, req) })
  return res.docs[0] ?? null
}

export type ConfirmOut = { uploadId: string; kind: FileKind; fileName: string; bytes: number; previewUrl?: string }

/**
 * Step 3 (03 §8.1): reads the stored file back. A photo must be JPEG, PNG, WebP or HEIC by its
 * first bytes and must decode; the server writes the stripped full-size copy and the three WebP
 * sizes and drops the raw upload. A document of any type is kept with its detected type.
 * Confirming twice answers the same.
 */
export async function confirmUpload(ctx: Ctx, uploadId: string): Promise<ConfirmOut | Fail> {
  const row = await uploadRow(ctx, undefined, uploadId)
  if (!row || row.status === 'claimed') return { error: 'not_found' }
  if (!storageConfigured()) return storageOff
  const kind = row.kind as FileKind
  const out = (previewKey?: string | null): Promise<ConfirmOut> | ConfirmOut =>
    previewKey
      ? presignPhoto(previewKey).then((previewUrl) => ({ uploadId, kind, fileName: row.fileName, bytes: Number(row.bytes), previewUrl }))
      : { uploadId, kind, fileName: row.fileName, bytes: Number(row.bytes) }
  if (row.status === 'confirmed') return out(kind === 'photo' ? (row.variants as Variants | null)?.['400'] : null)

  const size = await headSize(bucket(kind), row.pendingKey)
  if (size === null) return { error: 'validation', message: FILE_COPY.notUploaded }
  if (size > MAX_BYTES[kind]) {
    await deleteKeys(bucket(kind), [row.pendingKey])
    return { error: 'too_large', message: FILE_COPY.tooLarge(row.fileName, kind) }
  }
  const buf = await getBytes(bucket(kind), row.pendingKey)
  if (!buf) return { error: 'validation', message: FILE_COPY.notUploaded }
  const detected = sniff(buf.subarray(0, 512))

  if (kind === 'document') {
    await ctx.payload.update({ collection: 'comps-uploads', id: row.id, data: { status: 'confirmed', bytes: size, detectedType: detected }, depth: 0, ...as(ctx) })
    return { uploadId, kind, fileName: row.fileName, bytes: size }
  }

  const type = photoType(detected)
  const made = type ? await makePhoto(buf, type) : null
  if (!type || !made) {
    // The row stays pending; the nightly sweep removes it.
    await deleteKeys('photos', [row.pendingKey])
    return { error: 'validation', message: FILE_COPY.notPhoto(row.fileName) }
  }
  const keys = photoKeys(uploadId, made.original.ext)
  await putBytes('photos', keys.original, made.original.body, made.original.contentType)
  for (const w of PHOTO_WIDTHS) await putBytes('photos', keys[w], made.sizes[w], 'image/webp')
  const variants: Variants = { original: keys.original, '400': keys[400], '1200': keys[1200], '2000': keys[2000] }
  await ctx.payload.update({
    collection: 'comps-uploads',
    id: row.id,
    data: { status: 'confirmed', bytes: size, detectedType: type, contentType: type, width: made.width, height: made.height, variants },
    depth: 0,
    ...as(ctx),
  })
  // The raw upload may still hold location data: it goes as soon as the clean copies exist.
  await deleteKeys('photos', [row.pendingKey])
  return out(keys[400])
}

// ---------- claiming uploads into a listing (POST/PATCH listing input, panel documents) ----------

export type PhotosInput = { order?: (number | string)[]; remove?: number[] }
export type DocumentsInput = { add?: { uploadId: string; slot: string }[]; remove?: number[] }

const intList = (v: unknown, max: number) => Array.isArray(v) && v.length <= max && v.every((x) => typeof x === 'number' && Number.isInteger(x) && x > 0)

/** Shape of the listing input's `photos` (03 §5): 400 when wrong. */
export const photosShapeOk = (v: unknown): v is PhotosInput => {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  if (Object.keys(o).some((k) => k !== 'order' && k !== 'remove')) return false
  if (o.remove !== undefined && !intList(o.remove, 100)) return false
  if (o.order === undefined) return true
  if (!Array.isArray(o.order) || o.order.length > 100) return false
  const ok = o.order.every((x) => (typeof x === 'number' && Number.isInteger(x) && x > 0) || (typeof x === 'string' && UUID.test(x)))
  return ok && new Set(o.order).size === o.order.length
}

/** Shape of the listing input's `documents` (03 §5) and the panel's `add`: 400 when wrong. */
export const documentsShapeOk = (v: unknown): v is DocumentsInput => {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  if (Object.keys(o).some((k) => k !== 'add' && k !== 'remove')) return false
  if (o.remove !== undefined && !intList(o.remove, 100)) return false
  return o.add === undefined || addShapeOk(o.add)
}

const addShapeOk = (v: unknown) =>
  Array.isArray(v) &&
  v.length <= 50 &&
  v.every((a) => a && typeof a === 'object' && Object.keys(a).every((k) => k === 'uploadId' || k === 'slot') && typeof a.uploadId === 'string' && UUID.test(a.uploadId) && DOC_SLOTS.includes(a.slot)) &&
  new Set(v.map((a) => a.uploadId)).size === v.length

async function confirmedUploads(ctx: Ctx, req: Req, kind: FileKind, ids: string[]): Promise<Map<string, CompsUpload> | Fail> {
  const out = new Map<string, CompsUpload>()
  if (!ids.length) return out
  // Locked, so two saves cannot claim the same upload.
  const keys = ids.map((id) => `'uploads/${id}'`).join(',')
  await txSql(ctx.payload, req, `select "id" from "cms"."comps_uploads" where "pending_key" in (${keys}) for update`)
  const res = await ctx.payload.find({ collection: 'comps-uploads', where: { pendingKey: { in: ids.map((id) => `uploads/${id}`) } }, depth: 0, pagination: false, ...as(ctx, req) })
  for (const u of res.docs) if (u.kind === kind && u.status === 'confirmed') out.set(u.pendingKey.slice('uploads/'.length), u)
  if (ids.some((id) => !out.has(id))) return { error: 'validation', message: FILE_COPY.uploadGone, field: kind === 'photo' ? 'photos' : 'documents' }
  return out
}

const claim = (ctx: Ctx, req: Req, ids: number[]) =>
  ids.length ? ctx.payload.update({ collection: 'comps-uploads', where: { id: { in: ids } }, data: { status: 'claimed' }, depth: 0, ...as(ctx, req) }) : null

/**
 * The listing input's `photos` (03 §5): `remove` soft-deletes, `order` is the full order (cover
 * first) of kept photo ids and confirmed photo upload ids. Kept photos missing from `order` stay,
 * after the ordered ones. At most 20 (DATA-012). Positions are unique among live photos and the
 * index cannot be deferred, so photos that move are parked as deleted first and written back
 * with their new positions in one statement (P35).
 */
export async function applyPhotos(ctx: Ctx, req: Req, listingId: number, p: PhotosInput): Promise<Fail | null> {
  const live = (await ctx.payload.find({ collection: 'comps-listing-photos', where: { listing: { equals: listingId } }, sort: 'position', depth: 0, pagination: false, ...as(ctx, req) })).docs
  const removeIds = new Set((p.remove ?? []).filter((id) => live.some((x) => x.id === id)))
  const keep = live.filter((x) => !removeIds.has(x.id))
  const order = p.order ?? keep.map((x) => x.id)
  if (order.some((x) => typeof x === 'number' && !keep.some((k) => k.id === x))) return { error: 'validation', message: 'That photo is no longer on this listing. Open it again to check.', field: 'photos' }
  const final: (number | string)[] = [...order, ...keep.filter((k) => !order.includes(k.id)).map((k) => k.id)]
  if (final.length > MAX_PHOTOS) return { error: 'validation', message: FILE_COPY.maxPhotos, field: 'photos' }
  const uploads = await confirmedUploads(ctx, req, 'photo', final.filter((x): x is string => typeof x === 'string'))
  if (isFail(uploads)) return uploads

  for (const id of removeIds) await ctx.payload.update({ collection: 'comps-listing-photos', id, data: { deletedAt: new Date().toISOString() }, depth: 0, ...as(ctx, req) })
  const target = new Map(final.map((x, i) => [x, i]))
  const moving = keep.filter((k) => target.get(k.id) !== Number(k.position))
  if (moving.length) await txSql(ctx.payload, req, `update "cms"."comps_listing_photos" set "deleted_at" = now() where "id" in (${moving.map((m) => m.id).join(',')})`)
  for (const [uuid, u] of uploads) {
    const v = u.variants as Variants
    await ctx.payload.create({
      collection: 'comps-listing-photos',
      data: {
        listing: listingId,
        position: target.get(uuid)!,
        storageKey: v.original,
        variants: v,
        width: Number(u.width),
        height: Number(u.height),
        bytes: Number(u.bytes),
        contentType: (u.contentType ?? 'image/jpeg') as 'image/jpeg',
        originalName: u.fileName,
      },
      depth: 0,
      ...as(ctx, req),
    })
  }
  if (moving.length) {
    const values = moving.map((m) => `(${m.id}, ${target.get(m.id)})`).join(',')
    await txSql(ctx.payload, req, `update "cms"."comps_listing_photos" t set "position" = v.p, "deleted_at" = null from (values ${values}) as v(id, p) where t."id" = v.id`)
  }
  await claim(ctx, req, [...uploads.values()].map((u) => u.id))
  return null
}

/**
 * The listing input's `documents` and the panel's attach and remove (03 §5, §8.2): claims
 * confirmed document uploads into their slots and soft-deletes removed documents. Answers the
 * names, for H23 and H24.
 */
export async function applyDocuments(ctx: Ctx, req: Req, listingId: number, d: DocumentsInput): Promise<{ added: string[]; removed: string[] } | Fail> {
  const add = d.add ?? []
  const uploads = await confirmedUploads(ctx, req, 'document', add.map((a) => a.uploadId))
  if (isFail(uploads)) return uploads
  const added: string[] = []
  for (const a of add) {
    const u = uploads.get(a.uploadId)!
    await ctx.payload.create({
      collection: 'comps-listing-documents',
      data: { listing: listingId, slot: a.slot as DocSlot, fileName: u.fileName, bytes: Number(u.bytes), detectedType: u.detectedType ?? 'application/octet-stream', storageKey: u.pendingKey },
      depth: 0,
      ...as(ctx, req),
    })
    added.push(u.fileName)
  }
  await claim(ctx, req, [...uploads.values()].map((u) => u.id))
  const removed: string[] = []
  if (d.remove?.length) {
    const docs = await ctx.payload.find({ collection: 'comps-listing-documents', where: { and: [{ listing: { equals: listingId } }, { id: { in: d.remove } }] }, depth: 0, pagination: false, ...as(ctx, req) })
    for (const doc of docs.docs) {
      await ctx.payload.update({ collection: 'comps-listing-documents', id: doc.id, data: { deletedAt: new Date().toISOString() }, depth: 0, ...as(ctx, req) })
      removed.push(doc.fileName)
    }
  }
  return { added, removed }
}

/** H23 and H24 for the files a save or the panel added and removed. */
export async function fileHistory(ctx: Ctx, req: Req, listingId: number, r: { added: string[]; removed: string[] }): Promise<HistoryJSON[]> {
  const out: HistoryJSON[] = []
  if (r.added.length) out.push(await addHistory(ctx, req, listingId, 'files', FILE_COPY.uploaded(r.added)))
  if (r.removed.length) out.push(await addHistory(ctx, req, listingId, 'files', FILE_COPY.removed(r.removed)))
  return out
}

// ---------- reading ----------

export async function documentsOf(ctx: Ctx, req: Req | undefined, listingId: number): Promise<DocumentJSON[]> {
  const docs = await ctx.payload.find({ collection: 'comps-listing-documents', where: { listing: { equals: listingId } }, sort: 'createdAt', depth: 0, pagination: false, ...as(ctx, req) })
  return docs.docs.map((d) => ({ id: d.id, slot: d.slot as DocSlot, fileName: d.fileName, bytes: Number(d.bytes), uploadedOn: d.uploadedOn ?? '' }))
}

/** The listing's live photos, cover first, each with signed links valid for up to 12 hours (03 §8.3). */
export async function photosOf(ctx: Ctx, req: Req | undefined, listingId: number): Promise<PhotoJSON[]> {
  const res = await ctx.payload.find({ collection: 'comps-listing-photos', where: { listing: { equals: listingId } }, sort: 'position', depth: 0, pagination: false, ...as(ctx, req) })
  if (!res.docs.length || !storageConfigured()) return []
  return Promise.all(
    res.docs.map(async (p) => {
      const v = p.variants as Variants
      const urls = {} as Record<PhotoWidth, string>
      for (const w of PHOTO_WIDTHS) urls[w] = await presignPhoto(v[`${w}`])
      return { id: p.id, position: Number(p.position), width: Number(p.width), height: Number(p.height), urls }
    }),
  )
}

/** GET /api/listings/{id}/photos/links */
export async function photoLinks(ctx: Ctx, listingId: number): Promise<{ photos: PhotoJSON[]; expiresAt: string } | Fail> {
  if (!(await oneListing(ctx, {}, listingId))) return { error: 'not_found' }
  // Taken before signing, so it is never later than the links' real end.
  const expiresAt = new Date(photoPeriod(Date.now()) + LINK_SECONDS.photo * 1000).toISOString()
  return { photos: await photosOf(ctx, undefined, listingId), expiresAt }
}

/**
 * GET /api/listings/{id}/documents/{docId}/link: a 5-minute link that downloads the file under
 * its name (`Content-Disposition: attachment`); unsafe types answer as octet-stream (01 §8).
 */
export async function documentLink(ctx: Ctx, listingId: number, docId: number): Promise<{ url: string; expiresAt: string } | Fail> {
  const res = await ctx.payload.find({ collection: 'comps-listing-documents', where: { and: [{ id: { equals: docId } }, { listing: { equals: listingId } }] }, depth: 0, limit: 1, ...as(ctx) })
  const d = res.docs[0]
  if (!d || !(await oneListing(ctx, {}, listingId))) return { error: 'not_found' }
  if (!storageConfigured()) return storageOff
  const url = await presignGet('documents', d.storageKey, { expiresIn: LINK_SECONDS.document, download: d.fileName, contentType: downloadType(d.detectedType, d.fileName) })
  return { url, expiresAt: expiresIn(LINK_SECONDS.document) }
}

// ---------- the panel (03 §8.2, saved at once) ----------

export const ATTACH_KEYS = ['version', 'add'] as const
export type PanelOut = { listing: ListingJSON; documents: DocumentJSON[]; history: HistoryJSON[] }

async function panelChange(ctx: Ctx, id: number, version: unknown, d: DocumentsInput): Promise<PanelOut | Fail> {
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 1) return { error: 'bad_request' }
  return inTx(ctx.payload, async (req) => {
    const locked = await lockListing(ctx, req, id)
    if (!locked) return { error: 'not_found' }
    if (locked.version !== version) return { error: 'version_conflict', current: locked.listing }
    const r = await applyDocuments(ctx, req, id, d)
    if (isFail(r)) return r
    if (d.remove?.length && !r.removed.length) return { error: 'not_found' }
    const history = await fileHistory(ctx, req, id, r)
    // A bookkeeping write, so the listing's version moves and other screens see the change.
    await ctx.payload.update({ collection: 'comps-listings', id, data: {}, depth: 0, ...as(ctx, req) })
    return { listing: (await oneListing(ctx, req, id))!, documents: await documentsOf(ctx, req, id), history }
  })
}

/** POST /api/listings/{id}/documents `{ version, add }`: attach confirmed uploads, H23. */
export async function attachDocuments(ctx: Ctx, id: number, body: Partial<Record<(typeof ATTACH_KEYS)[number], unknown>>): Promise<PanelOut | Fail> {
  if (!addShapeOk(body.add) || !(body.add as unknown[]).length) return { error: 'bad_request' }
  return panelChange(ctx, id, body.version, { add: body.add as DocumentsInput['add'] })
}

/** DELETE /api/listings/{id}/documents/{docId}?version=n: soft delete, H24. */
export async function removeDocument(ctx: Ctx, id: number, docId: number, version: number | null): Promise<PanelOut | Fail> {
  return panelChange(ctx, id, version, { remove: [docId] })
}

/** Storage keys of a photo row, for the purge. */
export const photoRowKeys = (p: { storageKey: string; variants?: unknown }) => {
  const v = (p.variants ?? {}) as Partial<Variants>
  return [...new Set([p.storageKey, v.original, v['400'], v['1200'], v['2000']].filter((k): k is string => !!k))]
}
