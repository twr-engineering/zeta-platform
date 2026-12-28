import { execSync } from 'node:child_process'

import config from '@payload-config'
import { getPayload, type Payload } from 'payload'
import type { User } from '@zeta/cms-config/types'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { createDeal, isFail, updateCity, type Ctx } from '@/lib/data'
import {
  activateListing,
  addSoldListings,
  addSoldPrice,
  addToComps,
  closeListing,
  reopenListing,
  reserveListing,
  restoreDeal,
  takeOffListing,
  trashDeal,
  updateDeal,
  useExistingDeal,
} from '@/lib/data-actions'
import { createListing, getListing, patchListing, trashListing, type ListingBody, type ListingJSON } from '@/lib/data-listings'
import { DEAL_COPY } from '@/lib/deals'
import { manilaISO } from '@/lib/format'
import { isoDays } from '@/lib/listings'
import { purgeListings } from '@/lib/purge'

// The listing status actions (v2 PRD 02 §5 S5 to S14, S18, S19; 03 §6, §7, §9) on the Appendix D
// Settings (Cagayan de Oro City is used for comps).
const ADMIN = { email: 'db-actions-admin@example.test', password: 'db-test-password-1', name: 'Jong' }
let payload: Payload
let ctx: Ctx
const id: Record<string, number> = {}
const TODAY = manilaISO()
const LISTED = '2026-09-01'
const day = (offset: number) => new Date(Date.parse(`${TODAY}T00:00:00Z`) + offset * 86_400_000).toISOString().slice(0, 10)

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
  await purgeListings(payload)
  for (const n of ['Xavier Estates']) id[n] = await idOf('comps-locations', n)
  for (const n of ['Residential lot', 'Condo unit']) id[n] = await idOf('comps-property-types', n)
})

afterAll(async () => {
  await purgeListings(payload, ctx.user.id)
})

const ok = <T,>(out: T): Exclude<T, { error: unknown }> => {
  if (isFail(out)) throw new Error(JSON.stringify(out))
  return out as Exclude<T, { error: unknown }>
}
let n = 100
/** A published lot at Xavier Estates, listed on 1 Sep 2026, asking ₱9,000,000 for 300 sqm. */
const listed = async (o: ListingBody = {}): Promise<ListingJSON> =>
  ok(
    await createListing(ctx, {
      mode: 'Sale', typeId: id['Residential lot'], placeId: id['Xavier Estates'], propertyDetails: `B${n++} L7`, pin: '8.48930, 124.66200',
      area: '300', price: '9,000,000', title: 'A lot in Xavier Estates', dateListed: LISTED, agreementType: 'Non-exclusive', ...o, publish: true,
    }),
  ).listing
const v = (l: ListingJSON) => ({ version: l.version })
const texts = async (lid: number) => (ok(await getListing(ctx, lid)).history as { text: string }[]).map((h) => h.text)
const dealOf = async (dealId: number, trash = false) => (await payload.find({ collection: 'comps-deals', where: { id: { equals: dealId } }, trash, overrideAccess: true, limit: 1 })).docs[0]
const liveDeals = async () => (await payload.count({ collection: 'comps-deals', overrideAccess: true })).totalDocs

describe('reserve, back to active, take off, put back (S5, S6, S9, S10)', () => {
  it('reserve and back to active write H4 and H5; a second reserve is 409 status_changed', async () => {
    const l = await listed()
    const r = ok(await reserveListing(ctx, l.id, v(l)))
    expect(r.listing).toMatchObject({ status: 'Reserved', reservedOn: TODAY })
    expect(r.history.map((h) => [h.kind, h.text])).toEqual([['status', 'Marked reserved']])
    expect(await reserveListing(ctx, l.id, v(l))).toEqual({ error: 'status_changed', message: `${l.code} was already changed by someone else. Open it again to check.` })
    const a = ok(await activateListing(ctx, l.id, v(l)))
    expect(a.listing).toMatchObject({ status: 'Active', reservedOn: null, marketPeriods: [{ startedOn: LISTED, endedOn: null }] })
    expect(a.history[0].text).toBe('Back to active')
  })

  it('take off checks the date, closes the period and writes H10; put back counts the days off (H11) or not (H12)', async () => {
    const l = await listed()
    const off = (date: string | null) => takeOffListing(ctx, l.id, { ...v(l), reason: 'Agreement expired', date, note: '  seller   travelling ' })
    expect(await off(null)).toEqual({ error: 'validation', message: 'Enter the date.', field: 'date' })
    expect(await off(day(1))).toMatchObject({ message: 'That date is in the future.' })
    expect(await off('2026-08-31')).toMatchObject({ message: 'That date is before the listing date of 1 Sep 2026.' })
    expect(await takeOffListing(ctx, l.id, { ...v(l), reason: 'Bored', date: TODAY })).toEqual({ error: 'bad_request' })
    const o = ok(await off(day(-5)))
    expect(o.listing).toMatchObject({ status: 'Off', offReason: 'Agreement expired', offOn: day(-5), offNote: 'seller travelling', marketPeriods: [{ startedOn: LISTED, endedOn: day(-5), endReason: 'off_market' }] })
    expect(o.history[0].text).toMatch(/^Taken off the market: agreement expired \(on \d+ \w+ \d{4}\)$/)
    const p = ok(await activateListing(ctx, l.id, v(l)))
    expect(p.listing).toMatchObject({ status: 'Active', offReason: null, offOn: null, offNote: null })
    expect(p.listing.marketPeriods.map((x) => [x.startedOn, x.endedOn])).toEqual([[LISTED, day(-5)], [TODAY, null]])
    expect(p.history[0].text).toBe('Put back on the market after 5 days off')
    // Off and back the same day: H12; a close may not fall before the day it went back on.
    ok(await takeOffListing(ctx, l.id, { ...v(l), reason: 'Other', date: TODAY }))
    expect((ok(await activateListing(ctx, l.id, v(l)))).history[0].text).toBe('Put back on the market')
    expect(await closeListing(ctx, l.id, { ...v(l), price: null, date: day(-1) })).toEqual({
      error: 'validation', message: expect.stringMatching(/^That date is before the listing went back on the market on /), field: 'date',
    })
  })
})

describe('mark sold or leased (S7, S8, 04 §8.3)', () => {
  it('a sale with a price in a comps city makes its deal in the same transaction (H6); the second close is refused', async () => {
    const before = await liveDeals()
    const l = await listed()
    const out = ok(await closeListing(ctx, l.id, { ...v(l), price: '8,700,000', date: '2026-10-11', paymentMode: 'Bank loan', priceProof: 'Deed of sale' }))
    expect(out.listing).toMatchObject({ status: 'Closed', closedPrice: 8_700_000, closedOn: '2026-10-11', paymentMode: 'Bank loan', priceProof: 'Deed of sale', marketPeriods: [{ startedOn: LISTED, endedOn: '2026-10-11', endReason: 'sold' }] })
    expect(out.listing.liveDealId).toBe(out.deal!.id)
    expect(out.deal).toMatchObject({ listingId: l.id, price: 8_700_000, date: '2026-10-11', area: 300, asking: 9_000_000, dom: 40, fin: 'Bank loan', code: l.code, details: l.propertyDetails })
    expect(out.history.map((h) => [h.kind, h.text])).toEqual([['status', 'Marked sold at ₱8,700,000, added to the closed deals (on 11 Oct 2026)']])
    expect(await liveDeals()).toBe(before + 1)
    expect(await closeListing(ctx, l.id, { ...v(l), price: '8,700,000', date: TODAY })).toEqual({ error: 'status_changed', message: `${l.code} was already marked sold by someone else. Open it again to check.` })
  })

  it('no price: H8 and no deal; a rental needs its rent and never makes a deal (H9)', async () => {
    const before = await liveDeals()
    const l = await listed()
    const s = ok(await closeListing(ctx, l.id, { ...v(l), price: null, date: TODAY }))
    expect([s.deal, s.history[0].text]).toEqual([null, 'Marked sold, price not known'])
    const r = await listed({ mode: 'Rent', price: '35,000', area: '120' })
    expect(await closeListing(ctx, r.id, { ...v(r), price: '', date: TODAY })).toEqual({ error: 'validation', message: 'Enter the monthly rent agreed.', field: 'price' })
    const out = ok(await closeListing(ctx, r.id, { ...v(r), price: 33000, date: TODAY, paymentMode: 'Cash' }))
    expect(out.listing).toMatchObject({ status: 'Closed', closedPrice: 33_000, paymentMode: null, marketPeriods: [{ endReason: 'leased' }] })
    expect([out.deal, out.history[0].text]).toEqual([null, 'Marked leased at ₱33,000 a month'])
    expect(await liveDeals()).toBe(before)
  })

  it('the deal checks run in order: price per sqm, asking far below, sold far below', async () => {
    const l = await listed()
    expect(await closeListing(ctx, l.id, { ...v(l), price: '20,000', date: TODAY })).toMatchObject({ message: 'That works out to ₱67 per sqm, which looks wrong. Check the sold price and the listing’s area.' })
    expect(await closeListing(ctx, l.id, { ...v(l), price: '30,000,000', date: TODAY })).toMatchObject({ message: 'The asking price of ₱9,000,000 looks far below this sold price. Check the number.' })
    expect(await closeListing(ctx, l.id, { ...v(l), price: '3,000,000', date: TODAY })).toMatchObject({ message: 'The sold price is far below the asking price of ₱9,000,000. Check the number.' })
    expect(await closeListing(ctx, l.id, { ...v(l), price: 'lots', date: 'soon' })).toEqual({ error: 'bad_request' })
  })

  it('the same sale entered by hand answers 409 with that deal; "Use the deal already saved" links it (API-012)', async () => {
    const l = await listed({ propertyDetails: 'Blk 41 Lot 9' })
    const hand = ok(await createDeal(ctx, { locationId: id['Xavier Estates'], typeId: id['Residential lot'], pin: '8.48000, 124.66000', details: 'B41 L9', area: '310', price: '8,800,000', date: '2026-10-20', note: 'From the broker' })).deal
    const before = await liveDeals()
    const refused = await closeListing(ctx, l.id, { ...v(l), price: '8,800,000', date: '2026-10-20' })
    expect(refused).toMatchObject({ error: 'sale_already_entered', message: 'This sale is already in the closed deals: Xavier Estates, B41 L9, ₱8,800,000, sold 20 Oct 2026. Delete that deal first, then mark this listing sold, so the sale is not counted twice.' })
    expect((refused as unknown as { extra: { deal: { id: number } } }).extra.deal.id).toBe(hand.id)
    const out = ok(await useExistingDeal(ctx, l.id, { ...v(l), dealId: hand.id, paymentMode: 'Cash', priceProof: 'Broker confirmation' }))
    expect(out.listing).toMatchObject({ status: 'Closed', closedPrice: 8_800_000, closedOn: '2026-10-20', liveDealId: hand.id, priceProof: 'Broker confirmation' })
    expect(out.deal).toMatchObject({ id: hand.id, listingId: l.id, area: 300, lat: 8.4893, lng: 124.662, dom: 49, note: 'From the broker', fin: 'Cash' })
    expect(out.history[0].text).toBe('Marked sold at ₱8,800,000, added to the closed deals (on 20 Oct 2026)')
    expect(await liveDeals()).toBe(before)
    // A deal already linked cannot be used again.
    const other = await listed({ propertyDetails: 'B41 L9' })
    expect(await useExistingDeal(ctx, other.id, { ...v(other), dealId: hand.id })).toEqual({ error: 'status_changed', message: 'That deal has changed. Open it again to check.' })
  })
})

describe('add the sold price, reopen, and the deal rules (S11, S12, S18, S19, 03 §7)', () => {
  it('sold price makes the deal (H15); a second one is refused; reopen removes the deal (H14); its Undo is refused', async () => {
    const l = await listed()
    ok(await closeListing(ctx, l.id, { ...v(l), price: null, date: '2026-11-01' }))
    expect(await addSoldPrice(ctx, l.id, { ...v(l), price: '', date: '2026-11-01' })).toEqual({ error: 'validation', message: 'Enter the sold price.', field: 'price' })
    const sp = ok(await addSoldPrice(ctx, l.id, { ...v(l), price: '8,500,000', date: '2026-11-03', paymentMode: 'Pag-IBIG' }))
    expect(sp.listing).toMatchObject({ closedPrice: 8_500_000, closedOn: '2026-11-03', paymentMode: 'Pag-IBIG', marketPeriods: [{ endedOn: '2026-11-03' }] })
    expect(sp.deal).toMatchObject({ price: 8_500_000, date: '2026-11-03', dom: 63 })
    expect(sp.history.map((h) => [h.kind, h.text])).toEqual([['deal', 'Sold price added: ₱8,500,000, added to the closed deals']])
    expect(await addSoldPrice(ctx, l.id, { ...v(l), price: '8,600,000', date: '2026-11-03' })).toEqual({ error: 'status_changed', message: `${l.code} was changed by someone else. Open it again to check.` })

    const re = ok(await reopenListing(ctx, l.id, v(l)))
    expect(re.deletedDealId).toBe(sp.deal!.id)
    expect(re.listing).toMatchObject({ status: 'Active', closedPrice: null, closedOn: null, paymentMode: null, liveDealId: null })
    expect(re.listing.marketPeriods.map((p) => [p.startedOn, p.endedOn])).toEqual([[LISTED, '2026-11-03'], [TODAY, null]])
    expect(re.history[0].text).toBe('Reopened, closed deal removed from the comps')
    expect((await dealOf(sp.deal!.id, true)).deletedReason).toBe('reopened')
    expect(await reopenListing(ctx, l.id, v(l))).toEqual({ error: 'status_changed', message: `${l.code} was already reopened by someone else.` })
    expect(await restoreDeal(ctx, sp.deal!.id)).toEqual({ error: 'status_changed', message: 'This deal cannot be restored, because its listing is no longer sold.' })
    // Sold again: a new deal; the old one now meets a newer deal.
    const again = ok(await closeListing(ctx, l.id, { ...v(l), price: '8,400,000', date: TODAY }))
    expect(again.deal!.id).not.toBe(sp.deal!.id)
    expect(again.deal!.dom).toBe(isoDays(LISTED, '2026-11-03') + 0)
    expect(await restoreDeal(ctx, sp.deal!.id)).toEqual({ error: 'status_changed', message: 'This deal cannot be restored, because its listing has a newer closed deal.' })
  })

  it('deleting a listing’s deal sets compsDealRemoved (S19); add-to-comps then refuses; Undo brings it back with the listing’s facts', async () => {
    const l = await listed()
    const c = ok(await closeListing(ctx, l.id, { ...v(l), price: '9,100,000', date: '2026-11-10' }))
    const t = ok(await trashDeal(ctx, c.deal!.id))
    expect(t.listing).toMatchObject({ id: l.id, compsDealRemoved: true, liveDealId: null })
    expect(await addToComps(ctx, l.id, v(l))).toEqual({ error: 'status_changed', message: 'That listing has changed. Open it again to check.' })
    // The listing changes while the deal is in the trash; Undo takes the current facts.
    ok(await patchListing(ctx, l.id, { version: t.listing!.version, changes: { area: '320' } }))
    const r = ok(await restoreDeal(ctx, c.deal!.id))
    expect(r.deal).toMatchObject({ id: c.deal!.id, area: 320, listingId: l.id })
    expect(r.listing).toMatchObject({ compsDealRemoved: false, liveDealId: c.deal!.id })
    expect(ok(await restoreDeal(ctx, c.deal!.id)).deal.id).toBe(c.deal!.id)
  })

  it('a listing edit moves its live deal (S15); a deal edit moves the listing (S18) but never its place, type, area or pin', async () => {
    const l = await listed()
    const c = ok(await closeListing(ctx, l.id, { ...v(l), price: '8,700,000', date: '2026-10-11' }))
    const dealId = c.deal!.id
    ok(await updateDeal(ctx, dealId, { version: c.deal!.version, changes: { note: 'Seller relocated' } }))
    const edited = ok(await patchListing(ctx, l.id, { version: c.listing.version, changes: { area: '280', dateListed: '2026-09-11', price: '9,200,000' } }))
    expect(edited.listing.marketPeriods[0]).toMatchObject({ startedOn: '2026-09-11', endedOn: '2026-10-11' })
    const d = await dealOf(dealId)
    expect([Number(d.area), d.dom, Number(d.asking), d.note]).toEqual([280, 30, 9_200_000, 'Seller relocated'])

    expect(await updateDeal(ctx, dealId, { version: Number(d.version), changes: { date: '2026-09-01' } })).toEqual({ error: 'validation', message: 'That date is before the listing date of 11 Sep 2026.', field: 'date' })
    // A change to a locked field is refused, never dropped in silence (issue #77).
    for (const [field, value] of [['area', '999'], ['pin', '8.40000, 124.60000'], ['typeId', id['Condo unit']]] as const)
      expect(await updateDeal(ctx, dealId, { version: Number(d.version), changes: { note: 'x', [field]: value } })).toEqual({ error: 'validation', field, message: DEAL_COPY.fromListing(l.code) })
    expect((await dealOf(dealId)).note).toBe('Seller relocated')
    const u = ok(await updateDeal(ctx, dealId, { version: Number(d.version), changes: { price: '8,650,000', date: '2026-10-21', area: '280', pin: '8.48930, 124.66200' } }))
    expect(u.deal).toMatchObject({ price: 8_650_000, date: '2026-10-21', area: 280, lat: 8.4893, dom: 40 })
    expect(u.listing).toMatchObject({ closedPrice: 8_650_000, closedOn: '2026-10-21', marketPeriods: [{ endedOn: '2026-10-21' }] })
    expect(u.history.map((h) => [h.kind, h.text])).toEqual([['deal', 'Closed deal edited: sold price changed from ₱8,700,000 to ₱8,650,000, date sold changed to 21 Oct 2026']])
  })

  it('a deleted listing answers 404 to every action; its deal stays in the comps (S16)', async () => {
    const l = await listed()
    const c = ok(await closeListing(ctx, l.id, { ...v(l), price: '8,700,000', date: TODAY }))
    ok(await trashListing(ctx, l.id))
    expect(await reopenListing(ctx, l.id, v(l))).toEqual({ error: 'not_found' })
    expect(await reserveListing(ctx, l.id, v(l))).toEqual({ error: 'not_found' })
    expect(await dealOf(c.deal!.id)).toBeTruthy()
    expect(await reserveListing(ctx, l.id, {})).toEqual({ error: 'bad_request' })
  })
})

describe('a city turned on for comps (S13, S14)', () => {
  it('counts the sold listings to add; add-to-comps makes one deal (H17); add-sold-listings the rest (H18)', async () => {
    const city = (await payload.find({ collection: 'comps-cities', where: { and: [{ usedForComps: { equals: false } }, { retired: { equals: false } }] }, overrideAccess: true, limit: 1 })).docs[0]
    const cityOn = ok(await updateCity(ctx, city.id, { version: Number(city.version), changes: { inForms: true } })).city
    const place = await payload.create({
      collection: 'comps-locations',
      data: { name: "Actions test estate", kind: "Subdivision", city: city.id, lat: 8.5, lng: 124.6, version: 1, sortOrder: 999 } as never,
      overrideAccess: true,
    })
    const sold = async (o: ListingBody) => {
      const l = await listed({ placeId: place.id, ...o })
      const c = ok(await closeListing(ctx, l.id, { ...v(l), price: '8,000,000', date: TODAY }))
      expect(c.deal).toBeNull()
      return c.listing
    }
    const a = await sold({})
    const b = await sold({})
    // ₱94 per sqm sold (₱106 asked): sold, but not ready for the comps.
    await sold({ area: '85000' })
    const on = ok(await updateCity(ctx, city.id, { version: cityOn.version, changes: { usedForComps: true } }))
    expect(on.soldToAdd).toEqual({ ready: 2, missing: 1 })
    const one = ok(await addToComps(ctx, a.id, v(a)))
    expect(one.deal).toMatchObject({ listingId: a.id, price: 8_000_000 })
    expect(one.history.map((h) => [h.kind, h.text])).toEqual([['deal', 'Added to the closed deals']])
    expect(await addSoldListings(ctx, city.id, { version: on.city.version - 1 })).toMatchObject({ error: 'version_conflict' })
    const rest = ok(await addSoldListings(ctx, city.id, { version: on.city.version }))
    expect([rest.added, rest.missing, rest.listings.map((l) => l.id)]).toEqual([1, 1, [b.id]])
    expect((await texts(b.id)).at(-1)).toBe(`Added to the closed deals when ${city.name} was turned on for comps`)
    ok(await updateCity(ctx, city.id, { version: on.city.version, changes: { usedForComps: false } }))
  })
})
