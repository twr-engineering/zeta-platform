/**
 * `GET /api/sync?since={cursor}` (v2 PRD 03 §3, §9): the closed deals and listings changed since
 * the cursor, the ones deleted since then (by id), whether Settings changed, and the Manila day.
 * The browser calls it every 30 seconds while visible, on focus, when back online and at Manila
 * midnight. Not `server-only`, so db tests can call it.
 */
import { as, loadSettings, serializeDeal, type Ctx, type DealJSON } from './data'
import { summariesOf, type ListingJSON } from './data-listings'
import { manilaISO } from './format'

export type SyncJSON = {
  today: string
  cursor: string
  deals: DealJSON[]
  listings: ListingJSON[]
  deletedDealIds: number[]
  deletedListingIds: number[]
  settingsChanged: boolean
}

/** A cursor the server gave: an ISO time, not in the future by more than a minute. */
export const cursorOk = (s: string | null): s is string => !!s && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/.test(s) && Date.parse(s) <= Date.now() + 60_000

export async function syncSince(ctx: Ctx, since: string): Promise<SyncJSON> {
  // Taken before reading, so a write that lands meanwhile comes again next time (at worst twice).
  const cursor = new Date().toISOString()
  const changed = { updatedAt: { greater_than: since } }
  const gone = { deletedAt: { greater_than: since } }
  const one = { depth: 0, pagination: false as const, ...as(ctx) }
  const [deals, dealsGone, listings, listingsGone, ...settings] = await Promise.all([
    ctx.payload.find({ collection: 'comps-deals', where: changed, ...one }),
    ctx.payload.find({ collection: 'comps-deals', where: gone, trash: true, select: { deletedAt: true }, ...one }),
    ctx.payload.find({ collection: 'comps-listings', where: changed, ...one }),
    ctx.payload.find({ collection: 'comps-listings', where: gone, trash: true, select: { deletedAt: true }, ...one }),
    ...(['comps-locations', 'comps-property-types', 'comps-cities', 'comps-phases'] as const).map((collection) =>
      ctx.payload.count({ collection, where: changed, ...as(ctx) }),
    ),
  ])
  let dealJSON: DealJSON[] = []
  if (deals.docs.length) {
    const { locations, types } = await loadSettings(ctx, [])
    const locs = new Map(locations.map((l) => [l.id, l]))
    const tys = new Map(types.map((t) => [t.id, t]))
    dealJSON = deals.docs.map((d) => serializeDeal(d, locs, tys))
  }
  return {
    today: manilaISO(),
    cursor,
    deals: dealJSON,
    listings: listings.docs.length ? await summariesOf(ctx, listings.docs) : [],
    deletedDealIds: dealsGone.docs.map((d) => d.id),
    deletedListingIds: listingsGone.docs.map((d) => d.id),
    settingsChanged: settings.some((c) => c.totalDocs > 0),
  }
}
