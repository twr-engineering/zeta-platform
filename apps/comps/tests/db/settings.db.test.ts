import { execSync } from 'node:child_process'

import config from '@payload-config'
import { getPayload, type Payload } from 'payload'
import type { User } from '@zeta/cms-config/types'
import { beforeAll, describe, expect, it } from 'vitest'

import {
  createLocation,
  createType,
  deleteLocation,
  deleteType,
  ensureDefaultSettings,
  listAllCities,
  loadBootstrap,
  updateCity,
  updateLocation,
  updateType,
  type Ctx,
  type LocationJSON,
} from '@/lib/data'
import { SAMPLE_DIR, importPsgc, readPsgcDir } from '@/lib/psgc'

// Settings rules against the API layer (v2 PRD part 06f, part 03 §9 and §11) on the Appendix D sample set.
// Reseeds first, so it can run in any order with the e2e suite.
const ADMIN = { email: 'db-settings-admin@example.test', password: 'db-test-password-1', name: 'Jong' }
let payload: Payload
let ctx: Ctx

const idOf = async (collection: 'comps-locations' | 'comps-property-types' | 'comps-cities', name: string) =>
  (await payload.find({ collection, where: { name: { equals: name } }, overrideAccess: true, limit: 1 })).docs[0].id
const versionOf = async (collection: 'comps-locations' | 'comps-property-types' | 'comps-cities', id: number) =>
  Number((await payload.findByID({ collection, id, overrideAccess: true, depth: 0 })).version)
const place = async (name: string) => (await loadBootstrap(ctx)).locations.find((l) => l.name === name) as LocationJSON
/** PATCH a place with its current version. */
const patchPlace = async (id: number, changes: Record<string, unknown>, phases?: Record<string, unknown>) =>
  updateLocation(ctx, id, { version: await versionOf('comps-locations', id), changes, ...(phases ? { phases } : {}) })
const patchType = async (id: number, changes: Record<string, unknown>) => updateType(ctx, id, { version: await versionOf('comps-property-types', id), changes })
const patchCity = async (id: number, changes: Record<string, unknown>) => updateCity(ctx, id, { version: await versionOf('comps-cities', id), changes })
const pool = () => (payload.db as unknown as { pool: { query: (q: string, p?: unknown[]) => Promise<{ rows: Record<string, unknown>[] }> } }).pool

beforeAll(async () => {
  payload = await getPayload({ config })
  const found = await payload.find({ collection: 'users', where: { email: { equals: ADMIN.email } }, overrideAccess: true, limit: 1 })
  const user = (found.docs[0] ??
    (await payload.create({ collection: 'users', data: { ...ADMIN, roles: ['comps-admin'] }, overrideAccess: true }))) as User
  ctx = { payload, user }
  execSync('node --import tsx scripts/seed-sample.ts --reset', {
    cwd: new URL('../..', import.meta.url).pathname,
    env: { ...process.env, ADMIN_EMAIL: ADMIN.email, APP_ENV: process.env.APP_ENV || 'test' },
    stdio: 'pipe',
  })
})

describe('bootstrap', () => {
  it('returns Settings in order with deal counts, cities with barangays, and the 75 deals', async () => {
    const b = await loadBootstrap(ctx)
    expect(b.deals).toHaveLength(75)
    expect(b.locations.map((l) => l.name).slice(0, 3)).toEqual(['Xavier Estates', 'Pueblo de Oro', 'Teakwood Hills'])
    expect(b.locations.find((l) => l.name === 'Xavier Estates')?.dealCount).toBe(28)
    expect(b.locations.find((l) => l.name === 'Centrio')?.dealCount).toBe(11)
    expect(b.types.find((t) => t.name === 'Condo unit')?.dealCount).toBe(8)
    const legacy = b.deals.find((d) => d.location.id === null)!
    expect(legacy.location).toEqual({ id: null, name: 'Old Masterson Road', kind: '' })
    const deal = b.deals.find((d) => d.location.name === 'Xavier Estates')!
    expect(deal.pp).toBeCloseTo(deal.price / deal.area, 2)
    // Cities in forms, used for comps or holding a place (v2 part 03 §3), in Settings order.
    expect(b.cities.map((c) => [c.name, c.inForms, c.usedForComps])).toEqual([
      ['Cagayan de Oro City', true, true],
      ['Cebu City', true, false],
      ['Lapu-Lapu City', true, false],
    ])
    const cdo = b.cities[0]
    expect(cdo.region).toBe('Northern Mindanao')
    expect(cdo.barangays.length).toBe(80)
  })

  it('inserts the v2 default places with their city, barangay and phases (part 02 §8)', async () => {
    const b = await loadBootstrap(ctx)
    const city = new Map(b.cities.map((c) => [c.id, c]))
    const brgy = (l: LocationJSON) => (l.barangayId === null ? null : city.get(l.cityId)!.barangays.find((x) => x.id === l.barangayId)!.name)
    const xe = b.locations.find((l) => l.name === 'Xavier Estates')!
    expect([city.get(xe.cityId)!.name, brgy(xe), xe.phases.map((p) => p.name)]).toEqual(['Cagayan de Oro City', 'Balulang', ['Phase 1A', 'Phase 1B', 'Phase 2', 'Phase 3', 'Phase 4']])
    expect(brgy(b.locations.find((l) => l.name === 'Gran Europa')!)).toBe('Canito-an')
    const it = b.locations.find((l) => l.name === 'Cebu IT Park')!
    expect([city.get(it.cityId)!.name, brgy(it)]).toEqual(['Cebu City', 'Lahug (Pob.)'])
    const mn = b.locations.find((l) => l.name === 'Mactan Newtown')!
    expect([city.get(mn.cityId)!.name, brgy(mn), mn.phases.length]).toEqual(['Lapu-Lapu City', 'Mactan', 3])
    expect(b.locations.find((l) => l.name === 'Uptown inner roads')!.barangayId).toBeNull()
  })

  it('does not add the default lists again when Settings already has rows', async () => {
    expect(await ensureDefaultSettings(payload, ctx.user)).toEqual({ locations: 0, types: 0 })
  })
})

describe('PSGC import (DATA-017)', () => {
  it('is safe to repeat: keeps switches, versions and sort order', async () => {
    const cdo = await idOf('comps-cities', 'Cagayan de Oro City')
    const before = await payload.findByID({ collection: 'comps-cities', id: cdo, overrideAccess: true })
    expect(await importPsgc(payload, readPsgcDir(SAMPLE_DIR))).toMatchObject({ cities: 5, retired: { cities: 0, barangays: 0 } })
    const after = await payload.findByID({ collection: 'comps-cities', id: cdo, overrideAccess: true })
    expect([after.inForms, after.usedForComps, after.version, after.sortOrder]).toEqual([before.inForms, before.usedForComps, before.version, before.sortOrder])
  })

  it('lists every city for "Add a city", with province to tell same names apart', async () => {
    const all = (await listAllCities(ctx)).cities
    expect(all.find((c) => c.name === 'Gingoog City')).toMatchObject({ province: 'Misamis Oriental', inForms: false, usedForComps: false })
  })
})

describe('places', () => {
  const cdo = async () => idOf('comps-cities', 'Cagayan de Oro City')
  const balulang = async () => (await loadBootstrap(ctx)).cities.find((c) => c.name === 'Cagayan de Oro City')!.barangays.find((b) => b.name === 'Balulang')!.id

  it('refuses a duplicate name ignoring case, naming the saved entry (SET-006)', async () => {
    expect(await createLocation(ctx, { name: '  xavier   estates ', kind: 'Subdivision', cityId: await cdo(), barangayId: await balulang(), center: '8.47, 124.65' })).toEqual({
      error: 'validation',
      field: 'name',
      message: 'Xavier Estates is already on the list.',
    })
  })

  it('checks name, center, city, barangay, phase length, in order (part 04 §8.5)', async () => {
    const city = await cdo()
    expect(await createLocation(ctx, { name: 'A', center: 'nowhere' })).toMatchObject({ field: 'name', message: 'Enter the name of the subdivision or area.' })
    expect(await createLocation(ctx, { name: 'Somewhere', center: '124.6, 8.4' })).toMatchObject({
      field: 'center',
      message: 'Enter a map center inside the Philippines, for example 8.47000, 124.65000.',
    })
    expect(await createLocation(ctx, { name: 'Somewhere', center: '8.47, 124.65' })).toMatchObject({ field: 'city', message: 'Choose the city.' })
    // Iligan City is not in forms: refused as "Choose the city."
    expect(await createLocation(ctx, { name: 'Somewhere', center: '8.23, 124.24', cityId: await idOf('comps-cities', 'Iligan City'), kind: 'Zone' })).toMatchObject({ field: 'city' })
    expect(await createLocation(ctx, { name: 'Somewhere', center: '8.47, 124.65', cityId: city })).toMatchObject({
      field: 'barangay',
      message: 'Choose the barangay the subdivision is in. If it spans two, pick the main one.',
    })
    // A barangay of another city is refused the same way.
    const lahug = (await loadBootstrap(ctx)).cities.find((c) => c.name === 'Cebu City')!.barangays[0].id
    expect(await createLocation(ctx, { name: 'Somewhere', center: '8.47, 124.65', cityId: city, barangayId: lahug })).toMatchObject({ field: 'barangay' })
    expect(await createLocation(ctx, { name: 'Somewhere', center: '8.47, 124.65', cityId: city, kind: 'Zone', phases: ['x'.repeat(31)] })).toMatchObject({
      field: 'phases',
      message: 'Keep each phase or tower name under 30 characters.',
    })
  })

  it('adds last in order with phases (typed twice counts once), stores 6 decimals, Area keeps no barangay', async () => {
    const added = await createLocation(ctx, {
      name: 'Db  Test Place',
      kind: 'Zone',
      cityId: await cdo(),
      barangayId: await balulang(),
      center: '8.4712345678 124.6512345678',
      phases: ['Phase 1', 'phase 1', ' Phase   2 ', 'x'.repeat(30)],
    })
    expect(added).toMatchObject({ location: { name: 'Db Test Place', kind: 'Zone', barangayId: null, lat: 8.471235, lng: 124.651235, dealCount: 0, version: 1 } })
    const loc = (added as { location: LocationJSON }).location
    expect(loc.phases.map((p) => p.name)).toEqual(['Phase 1', 'Phase 2', 'x'.repeat(30)])
    expect(await deleteLocation(ctx, loc.id)).toEqual({ ok: true })
  })

  it('renames one row: every deal shows the new name, and the toast data has the counts (SET-001)', async () => {
    const id = await idOf('comps-locations', 'Xavier Estates')
    const renamed = await patchPlace(id, { name: 'Xavier Estates Uptown' })
    expect(renamed).toMatchObject({ dealsUsing: 28, listingsUsing: 0, location: { name: 'Xavier Estates Uptown' } })
    expect((await loadBootstrap(ctx)).deals.filter((d) => d.location.name === 'Xavier Estates Uptown')).toHaveLength(28)
    await patchPlace(id, { name: 'Xavier Estates' })
  })

  it('renames, removes and adds phases; a removed phase is kept for its records (SET-009, part 06f §5.1)', async () => {
    const xe = await place('Xavier Estates')
    const [p1a, p1b] = xe.phases
    const out = await patchPlace(xe.id, {}, { rename: [{ id: p1a.id, name: 'Phase 1A North' }], remove: [p1b.id], add: ['Phase 5', 'phase 5', 'Phase 2'] })
    expect(out).toMatchObject({ location: { name: 'Xavier Estates' } })
    const after = (out as { location: LocationJSON }).location
    expect(after.phases.filter((p) => !p.removed).map((p) => p.name)).toEqual(['Phase 1A North', 'Phase 2', 'Phase 3', 'Phase 4', 'Phase 5'])
    expect(after.phases.find((p) => p.id === p1b.id)).toEqual({ id: p1b.id, name: 'Phase 1B', removed: true })
    // Renaming to another live phase's name is refused.
    expect(await patchPlace(xe.id, {}, { rename: [{ id: p1a.id, name: 'phase 2' }] })).toEqual({ error: 'validation', field: 'phases', message: 'Phase 2 is already on the list.' })
    // A removed name can come back.
    expect(await patchPlace(xe.id, {}, { rename: [{ id: p1a.id, name: 'Phase 1A' }], add: ['Phase 1B'] })).toMatchObject({ location: { name: 'Xavier Estates' } })
  })

  it('answers 409 version_conflict when the place changed meanwhile (part 03 §9)', async () => {
    const id = await idOf('comps-locations', 'Teakwood Hills')
    const v = await versionOf('comps-locations', id)
    expect(await updateLocation(ctx, id, { version: v, changes: { center: '8.47701, 124.65501' } })).toMatchObject({ location: { version: v + 1 } })
    expect(await updateLocation(ctx, id, { version: v, changes: { center: '8.477, 124.655' } })).toEqual({
      error: 'version_conflict',
      message: 'Settings changed while you were editing. Close this window and try again.',
    })
    await patchPlace(id, { center: '8.477, 124.655' })
  })

  it('refuses to delete a place in use, naming the count (SET-003)', async () => {
    expect(await deleteLocation(ctx, await idOf('comps-locations', 'Centrio'))).toEqual({
      error: 'conflict',
      message: 'Used by 11 closed deals or listings. Hide it instead.',
    })
  })

  it('deletes an unused place with its phases; trashed deals keep its name as a legacy name', async () => {
    const created = (await createLocation(ctx, { name: 'Db Trash Place', kind: 'Zone', cityId: await cdo(), center: '8.47, 124.65', phases: ['Phase 1'] })) as { location: LocationJSON }
    const deal = await payload.create({
      collection: 'comps-deals',
      data: { location: created.location.id, propertyType: await idOf('comps-property-types', 'Residential lot'), area: 300, price: 9_000_000, dateSold: '2025-01-15', lat: 8.47, lng: 124.65, details: 'B1 L1', corner: false, version: 1 },
      user: ctx.user,
      overrideAccess: true,
    })
    await payload.update({ collection: 'comps-deals', id: deal.id, data: { deletedAt: new Date().toISOString() }, user: ctx.user, overrideAccess: true })
    const before = await payload.findByID({ collection: 'comps-deals', id: deal.id, trash: true, overrideAccess: true })
    expect(await deleteLocation(ctx, created.location.id)).toEqual({ ok: true })
    const after = await payload.findByID({ collection: 'comps-deals', id: deal.id, trash: true, overrideAccess: true, depth: 0 })
    expect(after.location ?? null).toBeNull()
    expect(after.legacyLocationName).toBe('Db Trash Place')
    expect(after.editedAt).toBe(before.editedAt) // not a user edit
    expect((await payload.count({ collection: 'comps-phases', where: { place: { equals: created.location.id } }, overrideAccess: true })).totalDocs).toBe(0)
    await payload.delete({ collection: 'comps-deals', id: deal.id, trash: true, overrideAccess: true })
  })

  it('hides a Subdivision with no barangay yet ("Not set"), but a dialog save asks for one (P23)', async () => {
    const alegria = await place('Alegria Hills')
    expect(alegria.barangayId).toBeNull()
    expect(await patchPlace(alegria.id, { hidden: true })).toMatchObject({ location: { hidden: true } })
    expect(await patchPlace(alegria.id, { hidden: false })).toMatchObject({ location: { hidden: false } })
    expect(await patchPlace(alegria.id, { name: 'Alegria Hills' })).toMatchObject({ field: 'barangay' })
  })

  it('keeps at least one place shown (SET-005)', async () => {
    const shown = (await loadBootstrap(ctx)).locations.filter((l) => !l.hidden)
    for (const l of shown.slice(1)) expect(await patchPlace(l.id, { hidden: true })).toMatchObject({ location: { hidden: true } })
    expect(await patchPlace(shown[0].id, { hidden: true })).toEqual({ error: 'conflict', message: 'At least one subdivision or area has to stay shown.' })
    for (const l of shown.slice(1)) await patchPlace(l.id, { hidden: false })
  })

  it('answers 404 for an unknown id and refuses unknown shapes', async () => {
    expect(await updateLocation(ctx, 999_999, { version: 1, changes: { name: 'Nope' } })).toEqual({ error: 'not_found' })
    const centrio = await idOf('comps-locations', 'Centrio')
    expect(await updateLocation(ctx, centrio, { version: 1, changes: { hidden: 'yes' } })).toEqual({ error: 'bad_request' })
    expect(await updateLocation(ctx, centrio, { changes: { hidden: true } })).toEqual({ error: 'bad_request' })
    expect(await updateLocation(ctx, centrio, { version: 1, changes: { colour: 'red' } })).toEqual({ error: 'bad_request' })
    expect(await createLocation(ctx, { name: 'Db Kind', kind: 'Village', center: '8.47, 124.65' })).toMatchObject({ error: 'validation', field: 'kind' })
  })
})

describe('property types', () => {
  it('locks the pricing form while deals use the type (SET-010)', async () => {
    const id = await idOf('comps-property-types', 'Condo unit')
    expect(await patchType(id, { form: 'lot' })).toEqual({ error: 'conflict', message: 'How it is priced is locked while deals use it.' })
    expect(await patchType(id, { form: 'condo', category: 'Residential' })).toMatchObject({ type: { form: 'condo' }, dealsUsing: 8 })
    const shop = await idOf('comps-property-types', 'Shophouse')
    expect(await patchType(shop, { form: 'lot' })).toMatchObject({ type: { form: 'lot' } })
    await patchType(shop, { form: 'house' })
  })

  it('saves an icon only when picked, and clears it back to the default (SET-011)', async () => {
    const t = (await createType(ctx, { name: 'Db Icon', category: 'Commercial', form: 'house', icon: null })) as { type: { id: number; icon: string | null } }
    expect(t.type.icon).toBeNull()
    expect(await patchType(t.type.id, { icon: 'store' })).toMatchObject({ type: { icon: 'store' } })
    expect(await patchType(t.type.id, { form: 'lot' })).toMatchObject({ type: { icon: 'store', form: 'lot' } })
    expect(await patchType(t.type.id, { icon: 'spaceship' })).toEqual({ error: 'bad_request' })
    expect(await patchType(t.type.id, { icon: null })).toMatchObject({ type: { icon: null } })
    expect(await deleteType(ctx, t.type.id)).toEqual({ ok: true })
  })

  it('offers exactly the four categories', async () => {
    expect(await createType(ctx, { name: 'Db Type', category: 'Mixed use', form: 'lot' })).toMatchObject({ error: 'validation', field: 'category' })
    expect(await patchType(await idOf('comps-property-types', 'Warehouse'), { category: 'Retail' })).toMatchObject({ error: 'validation', field: 'category' })
  })

  it('checks names, adds, renames with the deal count, and deletes when unused (SET-003, SET-004)', async () => {
    expect(await createType(ctx, { name: 'condo UNIT', category: 'Residential', form: 'condo' })).toMatchObject({ message: 'Condo unit is already on the list.' })
    expect(await createType(ctx, { name: ' ', category: 'Residential', form: 'condo' })).toMatchObject({ message: 'Enter the name of the property type.' })
    const t = (await createType(ctx, { name: 'Db Farm', category: 'Agricultural', form: 'house' })) as { type: { id: number; sortOrder: number } }
    expect(t.type.sortOrder).toBeGreaterThan(13)
    const beach = await idOf('comps-property-types', 'Beach lot')
    expect(await patchType(beach, { name: 'Beachfront lot' })).toMatchObject({ dealsUsing: 2 })
    await patchType(beach, { name: 'Beach lot' })
    expect(await deleteType(ctx, await idOf('comps-property-types', 'Office unit'))).toEqual({ error: 'conflict', message: 'Used by 1 closed deal or listing. Hide it instead.' })
    expect(await deleteType(ctx, t.type.id)).toEqual({ ok: true })
  })

  it('answers 409 version_conflict for an old version', async () => {
    const id = await idOf('comps-property-types', 'Townhouse')
    const v = await versionOf('comps-property-types', id)
    await updateType(ctx, id, { version: v, changes: { hidden: false } })
    expect(await updateType(ctx, id, { version: v, changes: { hidden: false } })).toMatchObject({ error: 'version_conflict' })
  })

  it('rolls the whole write back when it fails part-way', async () => {
    const run = Date.now() % 100000
    const a = (await createType(ctx, { name: `Db Race A ${run}` })) as { type: { id: number } }
    const b = (await createType(ctx, { name: `Db Race B ${run}` })) as { type: { id: number } }
    const results = await Promise.all([patchType(a.type.id, { name: `Db Race ${run}` }), patchType(b.type.id, { name: `db race ${run}` })])
    expect(results.filter((r) => 'type' in r).length).toBe(1)
    expect(results.find((r) => !('type' in r))).toMatchObject({ error: 'validation', field: 'name' })
    await deleteType(ctx, a.type.id)
    await deleteType(ctx, b.type.id)
  })
})

describe('cities (part 06f §7)', () => {
  it('adds a city from the PSGC list by turning In forms on (SET-017)', async () => {
    const gingoog = await idOf('comps-cities', 'Gingoog City')
    expect(await patchCity(gingoog, { inForms: true })).toMatchObject({ city: { name: 'Gingoog City', inForms: true, usedForComps: false }, soldToAdd: { ready: 0, missing: 0 } })
    expect((await loadBootstrap(ctx)).cities.find((c) => c.id === gingoog)?.barangays.length).toBeGreaterThan(50)
    await patchCity(gingoog, { inForms: false })
    expect((await loadBootstrap(ctx)).cities.some((c) => c.id === gingoog)).toBe(false)
  })

  it('comps on also turns In forms on; In forms off also turns comps off', async () => {
    const iligan = await idOf('comps-cities', 'Iligan City')
    expect(await patchCity(iligan, { usedForComps: true })).toMatchObject({ city: { inForms: true, usedForComps: true } })
    expect(await patchCity(iligan, { inForms: false })).toMatchObject({ city: { inForms: false, usedForComps: false } })
  })

  it('keeps at least one city on for comps (SET-012)', async () => {
    const cdo = await idOf('comps-cities', 'Cagayan de Oro City')
    expect(await patchCity(cdo, { usedForComps: false })).toEqual({ error: 'conflict', message: 'At least one city has to stay on for comps.' })
    expect(await patchCity(cdo, { inForms: false })).toEqual({ error: 'conflict', message: 'At least one city has to stay on for comps.' })
  })

  it('refuses bad shapes and old versions', async () => {
    const cebu = await idOf('comps-cities', 'Cebu City')
    expect(await updateCity(ctx, cebu, { version: 1, changes: { inForms: true, usedForComps: true } })).toEqual({ error: 'bad_request' })
    expect(await updateCity(ctx, cebu, { version: 1, changes: { inForms: 'yes' } })).toEqual({ error: 'bad_request' })
    const v = await versionOf('comps-cities', cebu)
    await updateCity(ctx, cebu, { version: v, changes: { inForms: true } })
    expect(await updateCity(ctx, cebu, { version: v, changes: { inForms: true } })).toMatchObject({ error: 'version_conflict' })
  })
})

describe('database backstops (comps v2 migration)', () => {
  it('raises the version on every update, whatever the writer sends', async () => {
    const id = await idOf('comps-locations', 'Pueblo de Oro')
    const v = await versionOf('comps-locations', id)
    await pool().query(`update "cms"."comps_locations" set "version" = 1, "hidden" = "hidden" where "id" = $1`, [id])
    expect(await versionOf('comps-locations', id)).toBe(v + 1)
  })

  it('refuses a barangay on an Area, a barangay of another city, pins outside the Philippines, comps without forms', async () => {
    const xe = await place('Xavier Estates')
    const cebuBrgy = (await loadBootstrap(ctx)).cities.find((c) => c.name === 'Cebu City')!.barangays[0].id
    await expect(pool().query(`update "cms"."comps_locations" set "barangay_id" = $1 where "id" = $2`, [cebuBrgy, xe.id])).rejects.toThrow(/not in city/)
    const zone = await place('Uptown inner roads')
    await expect(pool().query(`update "cms"."comps_locations" set "barangay_id" = $1 where "id" = $2`, [xe.barangayId, zone.id])).rejects.toThrow(/zone_no_barangay/)
    await expect(pool().query(`update "cms"."comps_locations" set "lng" = 115.9 where "id" = $1`, [xe.id])).rejects.toThrow(/lng_ph/)
    await expect(pool().query(`update "cms"."comps_cities" set "used_for_comps" = true, "in_forms" = false where "psgc_code" = '103504000'`)).rejects.toThrow(/comps_in_forms/)
    await expect(pool().query(`insert into "cms"."comps_phases" ("place_id", "name", "sort_order") values ($1, 'PHASE 2', 99)`, [xe.id])).rejects.toThrow(/place_name_uq/)
  })

  it('locks a used type\'s form in the database too', async () => {
    const id = await idOf('comps-property-types', 'Condo unit')
    await expect(pool().query(`update "cms"."comps_property_types" set "form" = 'lot' where "id" = $1`, [id])).rejects.toThrow(/form is locked/)
  })
})
