import config from '@payload-config'
import { getPayload, type Payload } from 'payload'
import type { User } from '@zeta/cms-config/types'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { isFail, relId, type Ctx } from '@/lib/data'
import { getListing, patchListing, trashListing } from '@/lib/data-listings'
import { purgeListings } from '@/lib/purge'
import { mapListing, placeKey } from '@/lib/respacio/map'
import type { Decision } from '@/lib/respacio/merge'
import type { PlaceRef, Source } from '@/lib/respacio/places'
import { runImport } from '@/lib/respacio/run'

// The Respacio import against a real database: first run, repeat runs, conflicts and decisions.
const ADMIN = { email: 'db-import-admin@example.test', password: 'db-test-password-1', name: 'Jong' }
const REF = `T${Date.now().toString(36).toUpperCase()}`
let payload: Payload
let ctx: Ctx
let places: Map<string, PlaceRef>
let types: Map<string, number>

const crm = (over: Record<string, unknown> = {}): Source => ({
  province: 'Misamis Oriental',
  complexPin: null,
  mapped: mapListing({
    view: {
      property_details: [{
        reference_no: REF, currency_code: 'PHP', property_for: 'Sale', property_sub_name: 'Residential Land', municipality_name: 'Cagayan de Oro City', city_name: 'Balulang',
        complex_name: 'Import test', property_title: 'Lot in the import test', description: 'First text', default_price: '3000000', price: '43700', plot_size: '300', latitude: '8.45', longitude: '124.62', ...over,
      }],
    },
  }),
})
const run = (s: Source[], apply = true, decisions?: Map<string, Decision[]>) => runImport(ctx, { active: s, gone: new Set() }, { places, types, apply, decisions })
const link = async () => (await payload.find({ collection: 'comps-imports', where: { sourceRef: { equals: REF } }, depth: 0, overrideAccess: true })).docs[0]
const listing = async () => {
  const out = await getListing(ctx, relId((await link()).listing)!)
  if (!out || isFail(out)) throw new Error('no listing')
  return out.listing
}
const edit = async (changes: Record<string, unknown>) => {
  const l = await listing()
  const out = await patchListing(ctx, l.id, { version: l.version, changes })
  if (isFail(out)) throw new Error(JSON.stringify(out))
}

beforeAll(async () => {
  payload = await getPayload({ config })
  const found = await payload.find({ collection: 'users', where: { email: { equals: ADMIN.email } }, overrideAccess: true, limit: 1 })
  ctx = { payload, user: (found.docs[0] ?? (await payload.create({ collection: 'users', data: { ...ADMIN, roles: ['comps-admin'] }, overrideAccess: true }))) as User }
  const place = (await payload.find({ collection: 'comps-locations', where: { name: { equals: 'Xavier Estates' } }, depth: 0, limit: 1, overrideAccess: true })).docs[0]
  places = new Map([[placeKey(crm().mapped.place), { placeId: place.id, barangayId: null }]])
  types = new Map((await payload.find({ collection: 'comps-property-types', depth: 0, pagination: false, overrideAccess: true })).docs.map((t) => [t.name, t.id]))
})
afterAll(async () => {
  await purgeListings(payload, ctx.user.id)
  await payload.delete({ collection: 'comps-imports', where: { sourceRef: { equals: REF } }, overrideAccess: true })
})

describe('Respacio import', () => {
  it('writes nothing on a dry run', async () => {
    expect((await run([crm()], false)).counts).toEqual({ 'to add': 1 })
    expect(await link()).toBeUndefined()
  })
  it('adds a draft with the Respacio code, then has nothing to do', async () => {
    expect((await run([crm()])).counts).toEqual({ added: 1 })
    expect(await listing()).toMatchObject({ code: REF, status: 'Draft', price: 3_000_000, area: 300, title: 'Lot in the import test' })
    expect((await run([crm()])).counts).toEqual({ unchanged: 1 })
  })
  it('takes a Respacio change and keeps a team edit to another field', async () => {
    await edit({ title: 'Our own title' })
    expect((await run([crm({ default_price: '2900000' })])).counts).toEqual({ updated: 1 })
    expect(await listing()).toMatchObject({ price: 2_900_000, title: 'Our own title' })
  })
  it('keeps the Comps value on a conflict until someone decides', async () => {
    await edit({ price: '2,800,000' })
    const now = [crm({ default_price: '2700000' })]
    const first = await run(now)
    expect(first.report).toEqual([{ ref: REF, result: 'conflict', field: 'price', comps: 2_800_000, respacio: 2_700_000, use: '' }])
    expect((await listing()).price).toBe(2_800_000)
    expect((await run(now)).counts.conflicts).toBe(1)
    await run(now, true, new Map([[REF, [{ field: 'price', comps: '2800000', respacio: '2700000', use: 'respacio' }]]]))
    expect((await listing()).price).toBe(2_700_000)
    expect((await run(now)).counts).toEqual({ unchanged: 1 })
  })
  it('does not bring back a listing the team deleted', async () => {
    await trashListing(ctx, (await listing()).id)
    expect((await run([crm({ default_price: '1000000' })])).counts).toEqual({ 'deleted in Comps': 1 })
  })
})
