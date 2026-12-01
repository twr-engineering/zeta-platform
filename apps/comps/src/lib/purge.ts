import { timingSafeEqual } from 'node:crypto'

import type { Payload } from 'payload'

/**
 * The nightly purge (comps.md C10, app PRD Q5): queues the shared config's `compsPurgeTrash` task
 * on the `comps` queue and runs that queue, so the run is recorded as a Payload job. Not
 * server-only, so db tests can call it.
 */
export async function runPurge(payload: Payload): Promise<{ purged: number }> {
  // Payload deletes a job once it completes, so the count comes from the rows themselves.
  const cutoff = new Date(Date.now() - 30 * 86_400_000).toISOString()
  const old = () =>
    payload.count({ collection: 'comps-deals', trash: true, where: { deletedAt: { less_than: cutoff } }, overrideAccess: true }).then((r) => r.totalDocs)
  const before = await old()
  const job = await payload.jobs.queue({ task: 'compsPurgeTrash', input: {}, queue: 'comps' })
  const res = await payload.jobs.run({ queue: 'comps' })
  const status = res.jobStatus?.[String(job.id)]?.status
  if (status && status !== 'success') throw new Error(`compsPurgeTrash ended with status ${status}`)
  const left = await old()
  if (left > 0) throw new Error(`compsPurgeTrash left ${left} deal(s) older than 30 days`)
  return { purged: before }
}

type Tx = { execute: (q: string) => Promise<unknown> }
type Drizzle = Tx & { transaction: <T>(fn: (tx: Tx) => Promise<T>) => Promise<T> }

/**
 * Removes listings for good, with their History, market periods, photos and documents (the purge
 * path: History deletes only with `zeta.purge` on, v2 02 §4.2). Deals keep themselves; their link
 * is cleared. `createdBy` limits it to one account's listings (tests); without it, every listing
 * (seed:sample --reset and staging:reset, never production). Listing codes stay used for ever.
 */
export async function purgeListings(payload: Payload, createdBy?: number): Promise<void> {
  const db = (payload.db as unknown as { drizzle: Drizzle }).drizzle
  const ids = `select "id" from "cms"."comps_listings"${createdBy === undefined ? '' : ` where "created_by_id" = ${Math.trunc(createdBy)}`}`
  await db.transaction(async (tx) => {
    await tx.execute(`select set_config('zeta.purge', 'on', true)`)
    await tx.execute(`update "cms"."comps_deals" set "listing_id" = null where "listing_id" in (${ids})`)
    for (const t of ['comps_listing_history', 'comps_listing_periods', 'comps_listing_photos', 'comps_listing_documents'])
      await tx.execute(`delete from "cms"."${t}" where "listing_id" in (${ids})`)
    await tx.execute(`delete from "cms"."comps_listings" where "id" in (${ids})`)
  })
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
