import { execSync } from 'node:child_process'

import config from '@payload-config'
import { getPayload, type Payload } from 'payload'
import type { User } from '@zeta/cms-config/types'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { createDeal, isFail, type Ctx, type Fail } from '@/lib/data'
import {
  activateListing,
  addSoldPrice,
  addToComps,
  closeListing,
  reopenListing,
  reserveListing,
  restoreDeal,
  takeOffListing,
  trashDeal,
  useExistingDeal,
} from '@/lib/data-actions'
import { createListing, getListing, patchListing, restoreListing, trashListing, type ListingJSON } from '@/lib/data-listings'
import { manilaISO } from '@/lib/format'
import { daysOnMarket } from '@/lib/listings'
import { purgeListings } from '@/lib/purge'

// T-SM-random (v2 PRD 10, design note L4): random sequences of every action on a few listings.
// No step may throw (the commit-time triggers turn any broken rule into an error), every refusal
// is one the API can give, and after each step the listing and its deal agree. RUNS x STEPS is
// 20 x 200 in the local gate; SM_RUNS, SM_STEPS and SM_SEED override (the nightly 100 x 500).
const RUNS = Number(process.env.SM_RUNS ?? 20)
const STEPS = Number(process.env.SM_STEPS ?? 200)
const SEED = Number(process.env.SM_SEED ?? Date.now() % 1_000_000)

const ADMIN = { email: 'db-sm-admin@example.test', password: 'db-test-password-1', name: 'Jong' }
let payload: Payload
let ctx: Ctx
const TODAY = manilaISO()
const day = (offset: number) => new Date(Date.parse(`${TODAY}T00:00:00Z`) + offset * 86_400_000).toISOString().slice(0, 10)
const LISTED = day(-60)
let place = 0
let lot = 0
let condo = 0

/** mulberry32: a small seeded generator, so a failing run can be replayed with SM_SEED. */
function rng(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

beforeAll(async () => {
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
  condo = await one('comps-property-types', 'Condo unit')
}, 120_000)

afterAll(async () => {
  await purgeListings(payload, ctx.user.id)
})

const ALLOWED = new Set(['status_changed', 'validation', 'sale_already_entered', 'not_found', 'version_conflict'])

describe(`state machine, random (${RUNS} x ${STEPS}, seed ${SEED})`, () => {
  it('never breaks a rule', async () => {
    const r = rng(SEED)
    const pick = <T,>(xs: readonly T[]): T => xs[Math.floor(r() * xs.length)]
    const counts: Record<string, number> = {}
    for (let run = 0; run < RUNS; run++) {
      const key = `B${900 + run} L${1 + Math.floor(r() * 50)}`
      const mk = async (o: Record<string, unknown>) => {
        const out = await createListing(ctx, { mode: 'Sale', typeId: lot, placeId: place, propertyDetails: key, pin: '8.48930, 124.66200', area: '300', price: '9,000,000', title: 'A lot for the state machine', agreementType: 'Non-exclusive', dateListed: LISTED, publish: true, confirmDuplicate: true, ...o })
        if (isFail(out)) throw new Error(JSON.stringify(out))
        return out.listing.id
      }
      const ids = [await mk({}), await mk({ propertyDetails: `B${900 + run} L99` }), await mk({ mode: 'Rent', typeId: condo, price: '35,000', area: '60' })]
      // A hand-entered twin of the first listing's sale, for "Use the deal already saved".
      const twin = await createDeal(ctx, { locationId: place, typeId: lot, pin: '8.48000, 124.66000', details: key, area: '310', price: '8,800,000', date: day(-20) })
      if (isFail(twin)) throw new Error(JSON.stringify(twin))
      const dealIds = new Set<number>([twin.deal.id])
      const deleted = new Set<number>()

      for (let step = 0; step < STEPS; step++) {
        const lid = pick(ids)
        const got = await getListing(ctx, lid)
        if (isFail(got)) throw new Error(`run ${run} step ${step}: listing ${lid} gone`)
        const l = got.listing as ListingJSON
        const b = { version: l.version }
        const date = pick([day(-61), LISTED, day(-30), day(-20), day(-3), TODAY, day(1)])
        const price = l.mode === 'Rent' ? pick(['', '33,000']) : pick([null, '', '8,800,000', '8,500,000', '20,000'])
        const action = pick(['reserve', 'activate', 'close', 'close', 'soldPrice', 'soldPrice', 'addToComps', 'useDeal', 'takeOff', 'reopen', 'patch', 'trashDeal', 'restoreDeal', 'trashListing'] as const)
        let out: unknown
        switch (action) {
          case 'reserve': out = await reserveListing(ctx, lid, b); break
          case 'activate': out = await activateListing(ctx, lid, b); break
          case 'close': out = await closeListing(ctx, lid, { ...b, price, date, paymentMode: pick([null, 'Cash']) }); break
          case 'soldPrice': out = await addSoldPrice(ctx, lid, { ...b, price: pick(['8,500,000', '8,800,000', '']), date: pick([l.closedOn ?? TODAY, TODAY, day(1)]) }); break
          case 'addToComps': out = await addToComps(ctx, lid, b); break
          case 'useDeal': out = await useExistingDeal(ctx, lid, { ...b, dealId: twin.deal.id }); break
          case 'takeOff': out = await takeOffListing(ctx, lid, { ...b, reason: 'Other', date }); break
          case 'reopen': out = await reopenListing(ctx, lid, b); break
          case 'patch': out = await patchListing(ctx, lid, { ...b, changes: pick([{ area: pick(['280', '300', '5']) }, { dateListed: pick([day(-70), LISTED, day(-40)]) }, { price: pick(['9,100,000', '']) }]) }); break
          case 'trashDeal': out = l.liveDealId ? await trashDeal(ctx, l.liveDealId) : { error: 'not_found' }; break
          case 'restoreDeal': {
            const d = pick([...deleted, twin.deal.id])
            out = await restoreDeal(ctx, d)
            if (!isFail(out)) deleted.delete(d)
            break
          }
          case 'trashListing':
            out = await trashListing(ctx, lid)
            if (!isFail(out)) out = await restoreListing(ctx, lid)
            break
        }
        const tag = `${action}:${isFail(out) ? (out as Fail).error : 'ok'}`
        counts[tag] = (counts[tag] ?? 0) + 1
        if (isFail(out)) {
          expect(ALLOWED.has((out as Fail).error), `run ${run} step ${step} ${action}: ${JSON.stringify(out)}`).toBe(true)
        } else {
          const o = out as { deal?: { id: number } | null; deletedDealId?: number | null }
          if (o.deal) dealIds.add(o.deal.id)
          if (o.deletedDealId) deleted.add(o.deletedDealId)
          if (action === 'trashDeal' && l.liveDealId) deleted.add(l.liveDealId)
        }

        // The listing and its deal agree after every step.
        const now = (await getListing(ctx, lid)) as { listing: ListingJSON }
        const x = now.listing
        const where = `run ${run} step ${step} ${action} on ${x.code} (seed ${SEED})`
        if (x.status === 'Draft') throw new Error(`${where}: back to Draft`)
        if (x.status !== 'Closed') expect([x.closedPrice, x.closedOn], where).toEqual([null, null])
        if (x.status !== 'Off') expect(x.offOn, where).toBeNull()
        if (x.status !== 'Reserved') expect(x.reservedOn, where).toBeNull()
        expect(x.marketPeriods.filter((p) => p.endedOn === null).length, where).toBe(x.status === 'Active' || x.status === 'Reserved' ? 1 : 0)
        if (x.liveDealId) {
          expect([x.status, x.mode, x.compsDealRemoved], where).toEqual(['Closed', 'Sale', false])
          const d = (await payload.find({ collection: 'comps-deals', where: { id: { equals: x.liveDealId } }, overrideAccess: true, limit: 1 })).docs[0]
          dealIds.add(d.id)
          expect([Number(d.price), d.dateSold, Number(d.area), d.dom], where).toEqual([x.closedPrice, x.closedOn, x.area, daysOnMarket({ status: x.status, dateListed: x.dateListed, periods: x.marketPeriods }, TODAY)])
        }
      }
      await purgeListings(payload, ctx.user.id)
      await payload.delete({ collection: 'comps-deals', where: { id: { in: [...dealIds, ...deleted] } }, trash: true, overrideAccess: true })
    }
    console.info(`state machine seed ${SEED}:`, JSON.stringify(counts))
    // Every action got through at least once over the whole run, so the walk reached each state.
    // (Add to the comps cannot succeed here: every listing is in a comps city, so a sale with a
    // price always has its deal. listing-actions.db.test.ts covers it.)
    if (RUNS * STEPS >= 1000) for (const a of ['reserve', 'activate', 'close', 'soldPrice', 'useDeal', 'takeOff', 'reopen', 'patch', 'trashDeal', 'restoreDeal']) expect(counts[`${a}:ok`] ?? 0, a).toBeGreaterThan(0)
  }, 1_800_000)
})
