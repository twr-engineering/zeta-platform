import 'server-only'

/**
 * The public listing feed's data (v2 PRD 03 §10, SEC-012 to SEC-014): Active and Reserved
 * listings that are not deleted, each turned public only by `publicListing`. Runs without a user
 * (the feed key is checked by the route), so it reads with `overrideAccess` and sends nothing
 * that is not on the allow-list.
 */
import type { Payload } from 'payload'

import { relId } from './data'
import { webMoveOf } from './data-listings'
import { cursorFor, feedSelect, type FeedQuery } from './feed'
import { listingUrl } from './listing'
import { publicListing, type FeedSource, type PublicListing } from './privacy/publicListing'
import type { Form, Kind } from './settings'
import { presignGet, storageConfigured } from './storage'

/** Photo links in the feed last 24 hours (03 §10). */
const PHOTO_SECONDS = 24 * 3600

type Row = FeedSource & { id: number; type: FeedSource['type']; placeName: string }

async function rows(payload: Payload): Promise<Row[]> {
  const sys = { depth: 0, pagination: false as const, overrideAccess: true }
  const [ls, locs, cities, types, phases] = await Promise.all([
    payload.find({ collection: 'comps-listings', where: { status: { in: ['Active', 'Reserved'] } }, ...sys }),
    payload.find({ collection: 'comps-locations', ...sys }),
    payload.find({ collection: 'comps-cities', ...sys }),
    payload.find({ collection: 'comps-property-types', ...sys }),
    payload.find({ collection: 'comps-phases', ...sys }),
  ])
  const loc = new Map(locs.docs.map((l) => [l.id, l]))
  const city = new Map(cities.docs.map((c) => [c.id, c]))
  const type = new Map(types.docs.map((t) => [t.id, t]))
  const phase = new Map(phases.docs.map((p) => [p.id, p.name]))
  const brgyIds = new Set<number>()
  for (const l of ls.docs) {
    const p = loc.get(relId(l.place)!)
    const b = p?.kind === 'Zone' ? relId(l.barangay) : relId(p?.barangay)
    if (b) brgyIds.add(b)
  }
  const brgys = brgyIds.size
    ? new Map((await payload.find({ collection: 'comps-barangays', where: { id: { in: [...brgyIds] } }, ...sys })).docs.map((b) => [b.id, b.name]))
    : new Map<number, string>()
  const out: Row[] = []
  for (const l of ls.docs) {
    const p = loc.get(relId(l.place)!)
    const t = type.get(relId(l.propertyType)!)
    if (!p || !t || !l.code) continue
    const b = p.kind === 'Zone' ? relId(l.barangay) : relId(p.barangay)
    const num = (v: number | null | undefined) => (v === null || v === undefined ? null : Number(v))
    out.push({
      id: l.id, code: l.code, mode: l.mode as 'Sale' | 'Rent', status: l.status, placeName: p.name, place: { name: p.name, kind: p.kind as Kind },
      phase: relId(l.phase) ? (phase.get(relId(l.phase)!) ?? null) : null, barangay: b ? (brgys.get(b) ?? null) : null, city: city.get(relId(p.city)!)?.name ?? '',
      type: { name: t.name, form: t.form as Form, category: t.category }, area: num(l.area), lotArea: num(l.lotArea), frontage: num(l.frontage), beds: num(l.beds),
      baths: num(l.baths), parking: num(l.parking), parkingIncluded: l.parkingIncluded ?? null, storeys: num(l.storeys), floorLevel: num(l.floorLevel),
      condition: l.condition ?? null, yearBuilt: num(l.yearBuilt), furnishing: l.furnishing ?? null, corner: !!l.corner, ridgeView: !!l.ridgeView, terrain: l.terrain ?? null,
      title: l.title ?? null, description: l.description ?? null, videoUrl: l.videoUrl ?? null, tourUrl: l.tourUrl ?? null, dateListed: l.dateListed ?? null,
      price: num(l.price), priceHidden: !!l.priceHidden, lat: num(l.lat), lng: num(l.lng), webExact: !!l.webExact, webMove: webMoveOf(l), photos: [],
    })
  }
  return out
}

/** Signed web-size links for the listings on this page, cover first. */
async function withPhotos(payload: Payload, list: Row[]): Promise<Row[]> {
  if (!list.length || !storageConfigured()) return list
  const ph = await payload.find({ collection: 'comps-listing-photos', where: { listing: { in: list.map((r) => r.id) } }, sort: 'position', depth: 0, pagination: false, overrideAccess: true })
  const by = new Map<number, Row['photos']>()
  for (const p of ph.docs) {
    const v = p.variants as Record<string, string> | null
    if (!v?.['400'] || !v['1200'] || !v['2000']) continue
    const sign = (k: string) => presignGet('photos', k, { expiresIn: PHOTO_SECONDS })
    const item = { w400: await sign(v['400']), w1200: await sign(v['1200']), w2000: await sign(v['2000']) }
    const id = relId(p.listing)!
    by.set(id, [...(by.get(id) ?? []), item])
  }
  return list.map((r) => ({ ...r, photos: by.get(r.id) ?? [] }))
}

const feedRow = (r: Row) => ({ ...r, type: r.type.name, place: r.placeName, typeInfo: r.type, placeInfo: r.place })

export async function feedList(payload: Payload, q: FeedQuery): Promise<{ items: PublicListing[]; nextCursor: string | null }> {
  const all = await rows(payload)
  const chosen = feedSelect(all.map(feedRow), q).slice(q.offset, q.offset + q.limit + 1)
  const more = chosen.length > q.limit
  const page = chosen.slice(0, q.limit).map((x) => all.find((r) => r.id === x.id)!)
  const items = (await withPhotos(payload, page)).map((r) => publicListing(r, listingUrl))
  return { items, nextCursor: more ? cursorFor(q.offset + q.limit) : null }
}

export async function feedOne(payload: Payload, code: string): Promise<PublicListing | null> {
  const r = (await rows(payload)).find((x) => x.code.toLowerCase() === code.toLowerCase())
  if (!r) return null
  return publicListing((await withPhotos(payload, [r]))[0], listingUrl)
}
