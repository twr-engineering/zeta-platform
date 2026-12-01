import { timingSafeEqual } from 'node:crypto'

import type { Payload } from 'payload'

import { UPLOAD_TTL_MS } from './files'
import { deleteKeys, storageConfigured } from './storage'

/**
 * The nightly purge (v2 01 §12 `purge-deleted`, 02 DATA-010, listings design §4.6). Closed deals
 * go through the shared config's `compsPurgeTrash` task on the `comps` queue (recorded as a
 * Payload job). Then, in this app because only it reaches file storage: listings deleted more
 * than 30 days ago with their History, periods, photos and documents; photo and document rows
 * deleted more than 30 days ago; uploads never claimed within 24 hours. Rows go first (one
 * transaction each), then their stored files, so a failed file delete leaves an orphan file,
 * never a row without its file. Safe to run twice. Not server-only, so db tests can call it.
 */
export type PurgeResult = { purged: number; listings: number; photos: number; documents: number; uploads: number; files: number }

export async function runPurge(payload: Payload, now = Date.now()): Promise<PurgeResult> {
  // Payload deletes a job once it completes, so the count comes from the rows themselves.
  const cutoff = new Date(now - 30 * 86_400_000).toISOString()
  const old = () =>
    payload.count({ collection: 'comps-deals', trash: true, where: { deletedAt: { less_than: cutoff } }, overrideAccess: true }).then((r) => r.totalDocs)
  const before = await old()
  const job = await payload.jobs.queue({ task: 'compsPurgeTrash', input: {}, queue: 'comps' })
  const res = await payload.jobs.run({ queue: 'comps' })
  const status = res.jobStatus?.[String(job.id)]?.status
  if (status && status !== 'success') throw new Error(`compsPurgeTrash ended with status ${status}`)
  const left = await old()
  if (left > 0) throw new Error(`compsPurgeTrash left ${left} deal(s) older than 30 days`)

  const db = drizzleOf(payload)
  const at = `'${cutoff}'::timestamptz`
  const listings = await purgeListingsWhere(payload, `"deleted_at" < ${at}`)
  const files: Files = { photos: [], documents: [] }
  const rows = { photos: 0, documents: 0, uploads: 0 }
  await db.transaction(async (tx) => {
    const p = await rowsOf(tx, `delete from "cms"."comps_listing_photos" where "deleted_at" < ${at} returning "storage_key", "variants"`)
    const d = await rowsOf(tx, `delete from "cms"."comps_listing_documents" where "deleted_at" < ${at} returning "storage_key"`)
    files.photos.push(...p.flatMap(photoFileKeys))
    files.documents.push(...d.map((r) => String(r.storage_key)))
    rows.photos = p.length
    rows.documents = d.length
  })
  await db.transaction(async (tx) => {
    const dayAgo = `'${new Date(now - UPLOAD_TTL_MS).toISOString()}'::timestamptz`
    const u = await rowsOf(tx, `delete from "cms"."comps_uploads" where "status" <> 'claimed' and "created_at" < ${dayAgo} returning "kind", "pending_key", "variants"`)
    for (const r of u) {
      if (r.kind === 'photo') files.photos.push(String(r.pending_key), ...photoFileKeys({ storage_key: null, variants: r.variants }))
      else files.documents.push(String(r.pending_key))
    }
    // Claimed rows have done their job: their files now belong to photo and document rows.
    await tx.execute(`delete from "cms"."comps_uploads" where "status" = 'claimed' and "created_at" < ${dayAgo}`)
    rows.uploads = u.length
  })
  const removed = await deleteFiles(merge(files, listings.files))
  return { purged: before, listings: listings.count, ...rows, files: removed }
}

type Row = Record<string, unknown>
type Tx = { execute: (q: string) => Promise<unknown> }
type Drizzle = Tx & { transaction: <T>(fn: (tx: Tx) => Promise<T>) => Promise<T> }
type Files = { photos: string[]; documents: string[] }

const drizzleOf = (payload: Payload) => (payload.db as unknown as { drizzle: Drizzle }).drizzle
const rowsOf = async (tx: Tx, q: string): Promise<Row[]> => ((await tx.execute(q)) as { rows: Row[] }).rows
const merge = (a: Files, b: Files): Files => ({ photos: [...a.photos, ...b.photos], documents: [...a.documents, ...b.documents] })

/** Every stored file of a photo row: the full-size copy and the three sizes. */
function photoFileKeys(r: Row): string[] {
  const v = (r.variants && typeof r.variants === 'object' ? r.variants : {}) as Record<string, string>
  return [r.storage_key, v.original, v['400'], v['1200'], v['2000']].filter((k): k is string => typeof k === 'string' && k.length > 0)
}

/** Deletes stored files (none when storage is not configured: then no file was ever stored). */
async function deleteFiles(f: Files): Promise<number> {
  if (!storageConfigured()) return 0
  const photos = [...new Set(f.photos)]
  const documents = [...new Set(f.documents)]
  await deleteKeys('photos', photos)
  await deleteKeys('documents', documents)
  return photos.length + documents.length
}

/**
 * Removes listings for good with their History, market periods, photos and documents (History
 * deletes only with `zeta.purge` on, v2 02 §4.2), in one transaction; answers their stored file
 * keys. Deals keep themselves; their link is cleared. Listing codes stay used for ever.
 */
async function purgeListingsWhere(payload: Payload, where: string): Promise<{ count: number; files: Files }> {
  const ids = `select "id" from "cms"."comps_listings" where ${where}`
  const files: Files = { photos: [], documents: [] }
  let count = 0
  await drizzleOf(payload).transaction(async (tx) => {
    await tx.execute(`select set_config('zeta.purge', 'on', true)`)
    await tx.execute(`update "cms"."comps_deals" set "listing_id" = null where "listing_id" in (${ids})`)
    for (const t of ['comps_listing_history', 'comps_listing_periods'])
      await tx.execute(`delete from "cms"."${t}" where "listing_id" in (${ids})`)
    const p = await rowsOf(tx, `delete from "cms"."comps_listing_photos" where "listing_id" in (${ids}) returning "storage_key", "variants"`)
    const d = await rowsOf(tx, `delete from "cms"."comps_listing_documents" where "listing_id" in (${ids}) returning "storage_key"`)
    files.photos.push(...p.flatMap(photoFileKeys))
    files.documents.push(...d.map((r) => String(r.storage_key)))
    count = (await rowsOf(tx, `delete from "cms"."comps_listings" where "id" in (${ids}) returning "id"`)).length
  })
  return { count, files }
}

/**
 * Removes listings for good, with their files (see purgeListingsWhere). `createdBy` limits it to
 * one account's listings and uploads (tests); without it, every listing and upload
 * (seed:sample --reset and staging:reset, never production).
 */
export async function purgeListings(payload: Payload, createdBy?: number): Promise<void> {
  const by = createdBy === undefined ? 'true' : `"created_by_id" = ${Math.trunc(createdBy)}`
  const { files } = await purgeListingsWhere(payload, by)
  const u = await rowsOf(drizzleOf(payload), `delete from "cms"."comps_uploads" where ${by} returning "kind", "pending_key", "variants"`)
  for (const r of u) {
    if (r.kind === 'photo') files.photos.push(String(r.pending_key), ...photoFileKeys({ storage_key: null, variants: r.variants }))
    else files.documents.push(String(r.pending_key))
  }
  await deleteFiles(files)
}

/**
 * Vercel Cron sends `Authorization: Bearer $CRON_SECRET` (ADR-17). Without the secret configured
 * the route is closed, never open. Compared in constant time.
 */
export function cronAuthorized(header: string | null, secret = process.env.CRON_SECRET): boolean {
  if (!secret || !header) return false
  const want = Buffer.from(`Bearer ${secret}`)
  const got = Buffer.from(header)
  return got.length === want.length && timingSafeEqual(got, want)
}
