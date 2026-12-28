import { execSync } from 'node:child_process'

import config from '@payload-config'
import { getPayload, type Payload } from 'payload'
import type { User } from '@zeta/cms-config/types'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { createLocation, deleteLocation, isFail, type Ctx } from '@/lib/data'
import {
  createListing,
  getListing,
  loadFullBootstrap,
  patchListing,
  publishListing,
  restoreListing,
  trashListing,
  type ListingBody,
  type ListingJSON,
  type ListingOut,
} from '@/lib/data-listings'
import { manilaISO } from '@/lib/format'
import { purgeListings } from '@/lib/purge'

// The listings API layer (v2 PRD part 03 §5, §6 publish, §9) on the Appendix D Settings: S1 to S4,
// S15 to S17, History lines, market periods, the same-property warning and version conflicts.
const ADMIN = { email: 'db-listings-admin@example.test', password: 'db-test-password-1', name: 'Jong' }
let payload: Payload
let ctx: Ctx
const id: Record<string, number> = {}
const TODAY = manilaISO()

const idOf = async (collection: 'comps-locations' | 'comps-property-types', name: string) =>
  (await payload.find({ collection, where: { name: { equals: name } }, overrideAccess: true, limit: 1 })).docs[0].id

beforeAll(async () => {
  payload = await getPayload({ config })
  const found = await payload.find({ collection: 'users', where: { email: { equals: ADMIN.email } }, overrideAccess: true, limit: 1 })
  const user = (found.docs[0] ?? (await payload.create({ collection: 'users', data: { ...ADMIN, roles: ['comps-admin'] }, overrideAccess: true }))) as User
  ctx = { payload, user }
  await purgeListings(payload, user.id)
  execSync('node --import tsx scripts/seed-sample.ts --reset', {
    cwd: new URL('../..', import.meta.url).pathname,
    env: { ...process.env, ADMIN_EMAIL: ADMIN.email, APP_ENV: process.env.APP_ENV || 'test' },
    stdio: 'pipe',
  })
  for (const n of ['Xavier Estates', 'Uptown main road, north stretch']) id[n] = await idOf('comps-locations', n)
  for (const n of ['Residential lot', 'House and lot', 'Condo unit']) id[n] = await idOf('comps-property-types', n)
})

afterAll(async () => {
  await purgeListings(payload, ctx.user.id)
})

/** A complete lot listing at Xavier Estates that passes every publish check. */
const full = (o: ListingBody = {}): ListingBody => ({
  mode: 'Sale', typeId: id['Residential lot'], placeId: id['Xavier Estates'], propertyDetails: `B${Math.floor(Math.random() * 9000) + 100} L1`,
  pin: '8.48930, 124.66200', area: '300', price: '9,000,000', title: 'Ridge-view lot in Xavier Estates', agreementType: 'Non-exclusive', ...o,
})
const ok = <T,>(out: T): Exclude<T, { error: unknown }> => {
  if (isFail(out)) throw new Error(JSON.stringify(out))
  return out as Exclude<T, { error: unknown }>
}

describe('POST /api/listings (S1, S2)', () => {
  it('saves a draft with only a place and type: a ZTP code, H1, created today, version 1', async () => {
    const out = ok(await createListing(ctx, { mode: 'Sale', typeId: id['Residential lot'], placeId: id['Xavier Estates'], publish: false }))
    expect(out.listing).toMatchObject({ status: 'Draft', version: 1, createdOn: TODAY, dateListed: null, marketPeriods: [], liveDealId: null, photoCount: 0 })
    expect(out.listing.code).toMatch(/^ZTP\d{4,}$/)
    expect(out.history.map((h) => [h.kind, h.text, h.enteredOn])).toEqual([['created', 'Draft created', TODAY]])
  })

  it('publish runs every check in order: the first failure is the pin, before the place (API-011)', async () => {
    expect(await createListing(ctx, { ...full({ pin: null, placeId: null }), publish: true })).toEqual({
      error: 'validation', message: 'Add the map pin. Paste it from Google Maps or click the map. A draft can be saved without it.', field: 'pin',
    })
    expect(await createListing(ctx, { ...full({ area: '5' }), publish: true })).toEqual({
      error: 'validation', message: 'Check the lot area. It should be between 10 and 1,000,000 sqm.', field: 'area',
    })
    // A draft still needs its place (row 4).
    expect(await createListing(ctx, { mode: 'Sale', typeId: id['Residential lot'], placeId: null, publish: false })).toMatchObject({ field: 'placeId' })
  })

  it('publishes: Active, listed today, one open period, H2 dated the day listed', async () => {
    const out = ok(await createListing(ctx, { ...full(), publish: true }))
    expect(out.listing).toMatchObject({ status: 'Active', dateListed: TODAY, marketPeriods: [{ startedOn: TODAY, endedOn: null, endReason: null }] })
    expect(out.history.map((h) => [h.kind, h.text, h.enteredOn])).toEqual([['status', 'Listed at ₱9,000,000', TODAY]])
  })

  it('an earlier date set by hand opens the period then; a rental reads "a month"; no price reads "no price"', async () => {
    const out = ok(await createListing(ctx, { ...full({ mode: 'Rent', price: '35,000', area: '120', dateListed: '2026-10-01' }), publish: true }))
    expect(out.listing).toMatchObject({ dateListed: '2026-10-01', dateListedByHand: true, marketPeriods: [{ startedOn: '2026-10-01' }] })
    expect(out.history[0]).toMatchObject({ text: 'Listed at ₱35,000 a month', enteredOn: '2026-10-01' })
    expect(await createListing(ctx, { ...full({ dateListed: '2999-01-01' }), publish: true })).toMatchObject({ message: 'The date listed is in the future.', field: 'dateListed' })
  })

  it('saves clean values: fields that do not fit dropped, phone with its code, social parsed, links fixed, key and search text', async () => {
    const out = ok(
      await createListing(ctx, {
        ...full({
          propertyDetails: 'Blk 77 Lot 9', beds: 3, sellerPhone: '09178512752', sellerPhoneCountry: 'PH', sellerSocialPlatform: 'Facebook',
          sellerSocialInput: 'https://www.instagram.com/mariasantos/?hl=en', videoUrl: 'youtu.be/x', sellerName: 'Maria Santos',
        }),
        publish: false,
      }),
    )
    expect(out.listing).toMatchObject({
      beds: null, propertyKey: 'b77l9', sellerPhone: '+63 917 851 2752', sellerPhoneCountry: 'PH', videoUrl: 'https://youtu.be/x',
      sellerSocial: { platform: 'Instagram', url: 'https://instagram.com/mariasantos', user: 'mariasantos' },
    })
    const [raw] = (await payload.find({ collection: 'comps-listings', where: { id: { equals: out.listing.id } }, overrideAccess: true })).docs
    expect(raw.searchText).toContain(out.listing.code.toLowerCase())
    expect(raw.searchText).toContain('maria santos')
    expect(raw.searchText).toContain('cdo')
    expect(raw.searchText).toContain('draft')
    expect(raw.searchText).not.toContain('917')
  })

  it('refuses malformed bodies (400)', async () => {
    expect(await createListing(ctx, { ...full(), publish: 'yes' })).toEqual({ error: 'bad_request' })
    expect(await createListing(ctx, { ...full({ beds: { n: 3 } as unknown as number }), publish: false })).toEqual({ error: 'bad_request' })
    expect(await createListing(ctx, { ...full({ mode: 'Rent', price: '35,000', area: '120', commissionType: 'Rate', commissionValue: 5 }), publish: false })).toEqual({ error: 'bad_request' })
  })
})

describe('the same-property warning (part 03 §6.1, API-013)', () => {
  it('publishing a listed property answers 409 with the listings found; confirmDuplicate saves; a draft never asks', async () => {
    const a = ok(await createListing(ctx, { ...full({ propertyDetails: 'Blk 5 Lot 6', sellerName: 'Maria Santos' }), publish: true }))
    const dup = await createListing(ctx, { ...full({ propertyDetails: 'B5 L6' }), publish: true })
    expect(dup).toMatchObject({ error: 'duplicate_warning', message: 'This property may already be listed' })
    expect((dup as unknown as { extra: { duplicates: unknown[] } }).extra.duplicates).toContainEqual({ id: a.listing.id, code: a.listing.code, status: 'Active', sellerName: 'Maria Santos' })
    ok(await createListing(ctx, { ...full({ propertyDetails: 'B5 L6' }), publish: false }))
    ok(await createListing(ctx, { ...full({ propertyDetails: 'B5 L6' }), publish: true, confirmDuplicate: true }))
  })
})

describe('PATCH /api/listings/{id} (S3, S15, part 03 §9)', () => {
  let l: ListingJSON
  beforeAll(async () => {
    l = ok(await createListing(ctx, { ...full({ dateListed: '2026-10-01' }), publish: true })).listing
  })
  const patch = (changes: ListingBody, o: { version?: number; overwrite?: boolean; confirmDuplicate?: boolean } = {}) =>
    patchListing(ctx, l.id, { version: o.version ?? l.version, changes, ...(o.overwrite !== undefined ? { overwrite: o.overwrite } : {}), ...(o.confirmDuplicate ? { confirmDuplicate: true } : {}) })
  const save = async (changes: ListingBody) => {
    const out = ok(await patch(changes)) as ListingOut
    l = out.listing
    return out
  }

  it('a price change keeps the previous price and writes H19; hiding the price writes H20 and showing it H21', async () => {
    const out = await save({ price: '8,500,000' })
    expect(l).toMatchObject({ price: 8_500_000, prevPrice: 9_000_000, priceChangedOn: TODAY })
    expect(out.history.map((h) => h.text)).toEqual(['Price changed from ₱9,000,000 to ₱8,500,000'])
    expect((await save({ priceHidden: true })).history.map((h) => h.text)).toEqual(['Price hidden on the website (Price upon request)'])
    expect((await save({ priceHidden: false })).history.map((h) => h.text)).toEqual(['Price shown on the website again'])
  })

  it('a changed date listed moves the first period and writes H22; a future date is refused', async () => {
    const out = await save({ dateListed: '2026-09-15' })
    expect(l.marketPeriods[0].startedOn).toBe('2026-09-15')
    expect(out.history.map((h) => h.text)).toEqual(['Date listed changed from 1 Oct 2026 to 15 Sep 2026'])
    expect(await patch({ dateListed: '2999-01-01' })).toMatchObject({ field: 'dateListed', message: 'The date listed is in the future.' })
  })

  it('a live listing gets every check; status is never accepted', async () => {
    expect(await patch({ title: 'Lot' })).toMatchObject({ field: 'title' })
    expect(await patch({ area: '5' })).toMatchObject({ field: 'area' })
    expect(await patchListing(ctx, l.id, { version: l.version, changes: { status: 'Closed' } as ListingBody })).toEqual({ error: 'bad_request' })
  })

  it('an old version answers 409 with the listing as saved; overwrite lays the changes over it', async () => {
    const stale = l.version
    await save({ title: 'Ridge-view lot, updated' })
    const c = await patch({ teamNotes: 'call first' }, { version: stale })
    expect(c).toMatchObject({ error: 'version_conflict', current: { id: l.id, title: 'Ridge-view lot, updated' } })
    const out = ok(await patch({ teamNotes: 'call first' }, { version: stale, overwrite: true })) as ListingOut
    expect(out.listing).toMatchObject({ title: 'Ridge-view lot, updated', teamNotes: 'call first', status: 'Active' })
    l = out.listing
  })

  it('moving a live listing onto a listed property asks first', async () => {
    const other = ok(await createListing(ctx, { ...full({ propertyDetails: 'B901 L2' }), publish: true })).listing
    expect(await patch({ propertyDetails: 'Blk 901 Lot 2' })).toMatchObject({ error: 'duplicate_warning', extra: { duplicates: [{ id: other.id }] } })
    ok(await patch({ propertyDetails: 'Blk 901 Lot 2' }, { confirmDuplicate: true }))
  })

  it('a draft gets the draft checks only', async () => {
    const d = ok(await createListing(ctx, { mode: 'Sale', typeId: id['Residential lot'], placeId: id['Xavier Estates'], publish: false })).listing
    const out = ok(await patchListing(ctx, d.id, { version: d.version, changes: { title: 'x' } })) as ListingOut
    expect(out.listing.title).toBe('x')
    expect(out.history).toEqual([])
  })
})

describe('publish a draft (S4)', () => {
  it('names the first missing piece; publishes with H3 and a period; a second publish is 409 status_changed', async () => {
    const d = ok(await createListing(ctx, { ...full({ title: null }), publish: false })).listing
    expect(await publishListing(ctx, d.id, { version: d.version })).toMatchObject({ error: 'validation', field: 'title' })
    const ready = (ok(await patchListing(ctx, d.id, { version: d.version, changes: { title: 'A ridge-view lot' } })) as ListingOut).listing
    const out = ok(await publishListing(ctx, d.id, { version: ready.version }))
    expect(out.listing).toMatchObject({ status: 'Active', dateListed: TODAY, marketPeriods: [{ startedOn: TODAY, endedOn: null }] })
    expect(out.history.map((h) => [h.kind, h.text])).toEqual([['status', 'Published']])
    expect(await publishListing(ctx, d.id, { version: out.listing.version })).toEqual({
      error: 'status_changed', message: `${d.code} was already changed by someone else. Open it again to check.`,
    })
  })
})

describe('delete and restore (S16, S17, DATA-010)', () => {
  it('a deleted listing leaves the bootstrap and answers 404; Undo brings it back as it was, twice is fine', async () => {
    const l = ok(await createListing(ctx, { ...full(), publish: true })).listing
    expect(await trashListing(ctx, l.id)).toEqual({ id: l.id })
    expect((await loadFullBootstrap(ctx)).listings.some((x) => x.id === l.id)).toBe(false)
    expect(await getListing(ctx, l.id)).toEqual({ error: 'not_found' })
    expect(await patchListing(ctx, l.id, { version: l.version + 1, changes: { title: 'x' } })).toEqual({ error: 'not_found' })
    expect(await trashListing(ctx, l.id)).toEqual({ error: 'not_found' })
    const back = ok(await restoreListing(ctx, l.id)).listing
    expect({ ...back, version: 0, updatedAt: 0 }).toEqual({ ...l, version: 0, updatedAt: 0 })
    expect(back.version).toBe(l.version + 2)
    ok(await restoreListing(ctx, l.id))
  })
})

describe('bootstrap and Settings (API-005)', () => {
  it('a place whose only listing is deleted says why it stays, and goes once the bin is empty (issue #80)', async () => {
    const home = await payload.findByID({ collection: 'comps-locations', id: id['Xavier Estates'], depth: 0, overrideAccess: true })
    const place = ok(await createLocation(ctx, { name: 'Bin Test Place', center: '8.47000, 124.65000', kind: 'Zone', cityId: home.city })).location
    const l = ok(await createListing(ctx, { mode: 'Sale', typeId: id['Residential lot'], placeId: place.id, publish: false })).listing
    expect(await deleteLocation(ctx, place.id)).toEqual({ error: 'conflict', message: 'Used by 1 closed deal or listing. Hide it instead.' })
    ok(await trashListing(ctx, l.id))
    expect((await loadFullBootstrap(ctx)).locations.find((p) => p.id === place.id)).toMatchObject({ dealCount: 0, listingCount: 0, binCount: 1 })
    expect(await deleteLocation(ctx, place.id)).toEqual({ error: 'conflict', message: 'Used by 1 deleted listing, kept for 30 days. Hide it instead.' })
    await purgeListings(payload, ctx.user.id)
    expect(await deleteLocation(ctx, place.id)).toEqual({ ok: true })
  })

  it('carries the listings with their periods, the Manila day and listing counts; a place with a listing is not deleted', async () => {
    const l = ok(await createListing(ctx, { ...full(), publish: true })).listing
    const b = await loadFullBootstrap(ctx)
    expect(b.today).toBe(TODAY)
    expect(b.listings.find((x) => x.id === l.id)).toMatchObject({ marketPeriods: [{ startedOn: TODAY }], documentSlots: { agreement: 0, title: 0, taxdec: 0, plan: 0, other: 0 } })
    expect(b.locations.find((p) => p.id === id['Xavier Estates'])!.listingCount).toBeGreaterThan(0)
    const out = await deleteLocation(ctx, id['Xavier Estates'])
    expect(out).toMatchObject({ error: 'conflict' })
    expect((out as { message: string }).message).toMatch(/^Used by \d+ closed deals or listings\. Hide it instead\.$/)
    const full2 = ok(await getListing(ctx, l.id))
    expect(full2.history.map((h) => h.text)).toEqual(['Listed at ₱9,000,000'])
  })
})
