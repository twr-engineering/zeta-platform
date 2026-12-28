import config from '@payload-config'
import { getPayload, type Payload } from 'payload'
import type { User } from '@zeta/cms-config/types'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import { isFail, relId, type Ctx } from '@/lib/data'
import { closeListing } from '@/lib/data-actions'
import { createListing, getListing, loadListings, patchListing, publishListing, trashListing, type ListingBody, type ListingJSON } from '@/lib/data-listings'
import { feedList, feedOne } from '@/lib/data-feed'
import { feedQuery } from '@/lib/feed'
import { manilaISO } from '@/lib/format'
import { purgeListings } from '@/lib/purge'
import { metres } from '@/lib/stats'

vi.mock('server-only', () => ({}))

// Issue #120 part A on a real database: the move behind the website's circle, the feed, the
// agreement type, and what listings from Respacio may be published without.
const ADMIN = { email: 'db-website-admin@example.test', password: 'db-test-password-1', name: 'Jong' }
const PIN = { lat: 8.489312, lng: 124.662987 }
let payload: Payload
let ctx: Ctx
let lot: number
let place: number
let n = 0

const ok = <T,>(out: T): Exclude<T, { error: unknown }> => {
  if (isFail(out)) throw new Error(JSON.stringify(out))
  return out as Exclude<T, { error: unknown }>
}
const body = (o: ListingBody = {}): ListingBody => ({
  mode: 'Sale', typeId: lot, placeId: place, propertyDetails: `B${7000 + ++n} L1`, pin: `${PIN.lat}, ${PIN.lng}`, area: '300', price: '9,000,000',
  title: 'Ridge-view lot in Xavier Estates', agreementType: 'Non-exclusive', ...o,
})
const add = async (o: ListingBody = {}, publish = true) => ok(await createListing(ctx, { ...body(o), publish })).listing
const importOne = async (o: ListingBody = {}) => {
  const ref = `W${Date.now().toString(36).toUpperCase()}${++n}`
  return ok(await createListing(ctx, { ...body({ propertyDetails: null, agreementType: null, ...o }), publish: false }, { code: ref, createdText: 'Imported', after: async () => {} })).listing
}
const raw = async (id: number) => (await payload.find({ collection: 'comps-listings', where: { id: { equals: id } }, trash: true, depth: 0, overrideAccess: true })).docs[0]
const move = async (id: number) => {
  const d = await raw(id)
  return [d.webMoveEast, d.webMoveNorth]
}
const save = async (l: ListingJSON, changes: ListingBody) => ok(await patchListing(ctx, l.id, { version: l.version, changes }))

beforeAll(async () => {
  payload = await getPayload({ config })
  const found = await payload.find({ collection: 'users', where: { email: { equals: ADMIN.email } }, overrideAccess: true, limit: 1 })
  ctx = { payload, user: (found.docs[0] ?? (await payload.create({ collection: 'users', data: { ...ADMIN, roles: ['comps-admin'] }, overrideAccess: true }))) as User }
  lot = (await payload.find({ collection: 'comps-property-types', where: { name: { equals: 'Residential lot' } }, overrideAccess: true })).docs[0].id
  place = (await payload.find({ collection: 'comps-locations', where: { name: { equals: 'Xavier Estates' } }, overrideAccess: true })).docs[0].id
})
/** Closed deals made here: left behind, the next run would find the same sale already entered. */
const deals: number[] = []
afterAll(async () => {
  await purgeListings(payload, ctx.user.id)
  if (deals.length) await payload.delete({ collection: 'comps-deals', where: { id: { in: deals } }, trash: true, overrideAccess: true })
})

describe('the move behind the circle (A1)', () => {
  it('starts on the area only, with a move of 103 to 241 m that the database picks', async () => {
    const l = await add()
    expect(l.webExact).toBe(false)
    const [e, north] = (await move(l.id)) as [number, number]
    expect(Number.isInteger(e) && Number.isInteger(north)).toBe(true)
    expect(Math.hypot(e, north)).toBeGreaterThanOrEqual(103)
    expect(Math.hypot(e, north)).toBeLessThanOrEqual(241)
  })

  it('stays the same after ten saves, a moved pin and two switches of the setting', async () => {
    let l = await add()
    const first = await move(l.id)
    const center = async () => {
      const f = (await feedOne(payload, l.code))!
      return [f.lat, f.lng]
    }
    const c = await center()
    for (let i = 0; i < 10; i++) l = (await save(l, { price: String(9_000_100 + i) })).listing
    l = (await save(l, { webExact: true })).listing
    l = (await save(l, { webExact: false })).listing
    expect(await center()).toEqual(c)
    expect(metres(PIN, { lat: c[0]!, lng: c[1]! })).toBeLessThan(300)
    l = (await save(l, { pin: '8.48000, 124.66000' })).listing
    expect(await move(l.id)).toEqual(first)
  })

  it('ignores a move sent with a write', async () => {
    const l = await add()
    const first = await move(l.id)
    for (const overrideAccess of [true, false])
      await payload.update({ collection: 'comps-listings', id: l.id, data: { webMoveEast: 1, webMoveNorth: 1 }, user: ctx.user, overrideAccess, depth: 0 })
    expect(await move(l.id)).toEqual(first)
    // The app's own API refuses a body with keys it does not know.
    expect(await patchListing(ctx, l.id, { version: l.version, changes: { webMoveEast: 1 } as ListingBody })).toEqual({ error: 'bad_request' })
    expect(await createListing(ctx, { ...body(), webMoveEast: 1, publish: false } as never)).toEqual({ error: 'bad_request' })
  })

  it('one property never gets two circles: a new listing takes the move of the one already there', async () => {
    const a = await add({ propertyDetails: 'B811 L1' })
    ok(await trashListing(ctx, a.id))
    const b = await add({ propertyDetails: 'Blk 811 Lot 1' })
    expect(await move(b.id)).toEqual(await move(a.id))
    const c = await add({ propertyDetails: 'B811 L2' })
    expect(await move(c.id)).not.toEqual(await move(a.id))
  })

  it('a draft that gets its block and lot later takes the move too; a published listing keeps its own', async () => {
    const a = await add({ propertyDetails: 'B812 L1' })
    const d = await add({ propertyDetails: null }, false)
    await save(d, { propertyDetails: 'B812 L1' })
    expect(await move(d.id)).toEqual(await move(a.id))
    const live = await add()
    const own = await move(live.id)
    ok(await patchListing(ctx, live.id, { version: live.version, changes: { propertyDetails: 'B812 L1' }, confirmDuplicate: true }))
    expect(await move(live.id)).toEqual(own)
  })

  it('without a block and lot, the same place with a pin within 10 m counts as the same property', async () => {
    const a = await importOne({ pin: '8.451100, 124.631100' })
    ok(await trashListing(ctx, a.id))
    // Imported again, pinned 3 m away; then typed in with its block and lot.
    const again = await importOne({ pin: '8.451120, 124.631120' })
    expect(await move(again.id)).toEqual(await move(a.id))
    const typed = await add({ propertyDetails: 'B813 L1', pin: '8.451100, 124.631100' })
    expect(await move(typed.id)).toEqual(await move(a.id))
    // 55 m away is another property, and so is another block and lot on the same pin.
    const far = await importOne({ pin: '8.451600, 124.631100' })
    expect(await move(far.id)).not.toEqual(await move(a.id))
    const [x, y] = [await add({ propertyDetails: 'B814 L1', pin: '8.452900, 124.632900' }), await add({ propertyDetails: 'B814 L2', pin: '8.452900, 124.632900' })]
    expect(await move(x.id)).not.toEqual(await move(y.id))
  })

  it('a draft that gets its pin later takes the move of the property there', async () => {
    const a = await importOne({ pin: '8.453300, 124.633300' })
    const d = await importOne({ pin: null })
    expect(await move(d.id)).not.toEqual(await move(a.id))
    await save(d, { pin: '8.453300, 124.633300' })
    expect(await move(d.id)).toEqual(await move(a.id))
  })

  it('a draft moved to another property gives back the move it took, and keeps one of its own', async () => {
    const a = await importOne({ pin: '8.454400, 124.634400' })
    const d = await importOne({ pin: '8.454400, 124.634400' })
    expect(await move(d.id)).toEqual(await move(a.id))
    const moved = (await save(d, { pin: '8.455900, 124.635900' })).listing
    const own = await move(d.id)
    expect(own).not.toEqual(await move(a.id))
    await save(moved, { pin: '8.457900, 124.637900' })
    expect(await move(d.id)).toEqual(own)
  })

  it('the feed holds neither the pin nor the move of an area-only listing, in the list and alone', async () => {
    const l = await add({ pin: '8.471357, 124.641753' })
    const [e, north] = await move(l.id)
    const list = await feedList(payload, feedQuery(new URLSearchParams('limit=50'))!)
    const mine = list.items.find((x) => x.code === l.code)!
    const one = await feedOne(payload, l.code)
    expect(one).toEqual(mine)
    expect(mine).toMatchObject({ locationExact: false, locationRadiusM: 300 })
    expect(JSON.stringify(list)).not.toMatch(/webMove|webExact|8\.47135|8\.47136|124\.64175/)
    expect(Object.values(mine)).not.toContain(e)
    expect(Object.values(mine)).not.toContain(north)
    await save(l, { webExact: true })
    expect(await feedOne(payload, l.code)).toMatchObject({ lat: 8.47136, lng: 124.64175, locationExact: true, locationRadiusM: null })
  })

  it('the team gets the move only when it opens one listing, for the preview', async () => {
    const l = await add()
    expect(JSON.stringify(await loadListings(ctx))).not.toContain('webMove')
    expect(ok(await getListing(ctx, l.id)).webMove).toEqual(await move(l.id))
  })

  it('a change writes History', async () => {
    const l = await add()
    const on = await save(l, { webExact: true })
    expect(on.history.map((h) => h.text)).toEqual(['Exact spot shown on the website'])
    const off = await save(on.listing, { webExact: false })
    expect(off.history.map((h) => h.text)).toEqual(['Exact spot hidden on the website (area only)'])
    const draft = await add({}, false)
    expect((await save(draft, { webExact: true })).history.map((h) => h.text)).toEqual(['Exact spot shown on the website'])
  })
})

describe('the agreement type (A3)', () => {
  const asks = { error: 'validation', field: 'agreementType', message: 'Choose the agreement type, Exclusive or Non-exclusive.' }
  it('publishing needs it, saving a draft does not', async () => {
    expect(await createListing(ctx, { ...body({ agreementType: null }), publish: true })).toEqual(asks)
    const d = await add({ agreementType: null }, false)
    expect(await publishListing(ctx, d.id, { version: d.version })).toEqual(asks)
  })
  it('a listing already live without one stays live, and the next save asks for it', async () => {
    const l = await add()
    await payload.update({ collection: 'comps-listings', id: l.id, data: { agreementType: null }, overrideAccess: true, depth: 0 })
    const now = ok(await getListing(ctx, l.id)).listing
    expect(now.status).toBe('Active')
    expect(await patchListing(ctx, l.id, { version: now.version, changes: { price: '9,100,000' } })).toEqual(asks)
  })
  it('a sold listing with a closed deal is never asked', async () => {
    const l = await add()
    await payload.update({ collection: 'comps-listings', id: l.id, data: { agreementType: null }, overrideAccess: true, depth: 0 })
    const now = ok(await getListing(ctx, l.id)).listing
    const sold = ok(await closeListing(ctx, l.id, { version: now.version, price: '8,500,000', date: manilaISO() }))
    if (sold.deal) deals.push(sold.deal.id)
    expect(sold.deal).not.toBeNull()
    expect((await save(sold.listing, { title: 'Another title for it' })).listing.title).toBe('Another title for it')
  })
})

describe('listings from Respacio (A3)', () => {
  it('only the import sets the mark', async () => {
    const l = await importOne()
    expect(l.imported).toBe(true)
    const typed = await add()
    expect(typed.imported).toBe(false)
    await payload.update({ collection: 'comps-listings', id: typed.id, data: { imported: true }, user: ctx.user, overrideAccess: false, depth: 0 })
    expect((await raw(typed.id)).imported).toBe(false)
    expect(await createListing(ctx, { ...body(), imported: true, publish: false } as never)).toEqual({ error: 'bad_request' })
  })
  it('publishes, sells and makes its closed deal without block and lot or agreement type', async () => {
    const l = await importOne()
    const live = ok(await publishListing(ctx, l.id, { version: l.version })).listing
    expect(live).toMatchObject({ status: 'Active', propertyDetails: null, agreementType: null })
    const sold = ok(await closeListing(ctx, l.id, { version: live.version, price: '8,400,000', date: manilaISO() }))
    if (sold.deal) deals.push(sold.deal.id)
    expect(sold.deal).not.toBeNull()
    const deal = (await payload.find({ collection: 'comps-deals', where: { listing: { equals: l.id } }, depth: 0, overrideAccess: true })).docs[0]
    expect([relId(deal.location), deal.details ?? null, Number(deal.price)]).toEqual([place, null, 8_400_000])
  })
  it('the same listing typed in the app stops at Publish', async () => {
    expect(await createListing(ctx, { ...body({ propertyDetails: null, agreementType: null }), publish: true })).toMatchObject({ field: 'propertyDetails' })
  })
})
