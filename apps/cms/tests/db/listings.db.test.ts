import config from '@payload-config'
import { sql } from '@payloadcms/db-postgres'
import { getPayload, type Payload } from 'payload'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import type { User } from '@/payload-types'

/**
 * Zeta Comps v2 listings schema (PRD v2 part 02 §4 to §7) against a real, migrated Postgres: one
 * direct-SQL test per database rule (DATA-004 to DATA-013, DATA-018, always-true rules 3 to 10).
 * Each write runs in its own transaction, so the checks deferred to commit run too.
 */
type SQL = ReturnType<typeof sql>
const run = `l${Date.now().toString(36)}`
let payload: Payload
let user: User
const ids = { cdo: 0, brgy: 0, otherBrgy: 0, sub: 0, zone: 0, lot: 0, house: 0, condo: 0, phase: 0, otherPhase: 0 }
const listings: number[] = []
const deals: number[] = []

type Drizzle = {
  execute: (q: SQL) => Promise<{ rows: Record<string, unknown>[] }>
  transaction: <T>(fn: (tx: { execute: (q: SQL) => Promise<{ rows: Record<string, unknown>[] }> }) => Promise<T>) => Promise<T>
}
const db = () => (payload.db as unknown as { drizzle: Drizzle }).drizzle
const rows = async (q: SQL) => (await db().execute(q)).rows
/** Runs the statements in one transaction; the promise rejects if any statement or the commit fails. */
const tx = (...qs: SQL[]) => db().transaction(async (t) => {
  let last: Record<string, unknown>[] = []
  for (const q of qs) last = (await t.execute(q)).rows
  return last
})
/** The Postgres error message of a failed write, through Drizzle's wrapper. */
const failure = async (p: Promise<unknown>): Promise<string> => {
  try {
    await p
  } catch (e) {
    const err = e as { message?: string; cause?: { message?: string } }
    return `${err.cause?.message ?? ''} ${err.message ?? ''}`
  }
  return 'no error'
}

type Row = Record<string, string | number | boolean | null>
const cols = (r: Row) => sql.join(Object.keys(r).map((k) => sql.raw(`"${k}"`)), sql`, `)
const vals = (r: Row) => sql.join(Object.values(r).map((v) => sql`${v}`), sql`, `)
const insertListing = (r: Row) => sql`INSERT INTO "cms"."comps_listings" (${cols(r)}) VALUES (${vals(r)}) RETURNING "id", "code", "created_on", "version"`
const insertPeriod = (r: Row) => sql`INSERT INTO "cms"."comps_listing_periods" (${cols(r)}) VALUES (${vals(r)})`
const historyLine = (listing: number | SQL, kind = 'status') =>
  sql`INSERT INTO "cms"."comps_listing_history" ("listing_id", "kind", "text", "created_by_id") VALUES (${listing}, ${kind}, ${'A test line'}, ${user.id})`
const set = (id: number, r: Row) =>
  sql`UPDATE "cms"."comps_listings" SET ${sql.join(Object.entries(r).map(([k, v]) => sql`${sql.raw(`"${k}"`)} = ${v}`), sql`, `)} WHERE "id" = ${id}`

/** A lot listing at the test Subdivision, Draft unless given. */
const base = (r: Row = {}): Row => ({ place_id: ids.sub, property_type_id: ids.lot, area: 300, lat: 8.489, lng: 124.662, created_by_id: user.id, ...r })

/** Adds a Draft, or an Active listing with its open period, in one transaction; returns its id. */
async function add(r: Row = {}, active = false): Promise<number> {
  if (!active) {
    const [l] = await tx(insertListing(base(r)))
    listings.push(Number(l.id))
    return Number(l.id)
  }
  const listed = (r.date_listed as string) ?? '2026-10-01'
  const id = await db().transaction(async (t) => {
    const [l] = (await t.execute(insertListing(base({ status: 'Active', date_listed: listed, ...r })))).rows
    await t.execute(insertPeriod({ listing_id: Number(l.id), started_on: listed }))
    return Number(l.id)
  })
  listings.push(id)
  return id
}

beforeAll(async () => {
  payload = await getPayload({ config })
  user = await payload.create({ collection: 'users', data: { email: `${run}@example.test`, password: `pw-${run}-long-enough`, roles: ['comps-admin'] } })
  ids.cdo = (await payload.find({ collection: 'comps-cities', where: { psgcCode: { equals: '104305000' } }, limit: 1, overrideAccess: true })).docs[0].id
  const brgys = await payload.find({ collection: 'comps-barangays', where: { city: { equals: ids.cdo } }, limit: 1, overrideAccess: true })
  ids.brgy = brgys.docs[0]?.id ?? (await payload.create({ collection: 'comps-barangays', data: { name: `Test ${run}`, city: ids.cdo, psgcCode: `9${Date.now()}`.slice(0, 10), retired: false }, overrideAccess: true })).id
  const other = (await payload.find({ collection: 'comps-cities', where: { id: { not_equals: ids.cdo } }, limit: 1, overrideAccess: true })).docs[0]
    // A new database has only Cagayan de Oro.
    ?? (await payload.create({ collection: 'comps-cities', data: { name: `Other city ${run}`, psgcCode: `7${Date.now()}`.slice(0, 10), region: 'Test region', version: 1, inForms: false, usedForComps: false, retired: false, sortOrder: 999 }, overrideAccess: true }))
  ids.otherBrgy = (await payload.find({ collection: 'comps-barangays', where: { city: { equals: other.id } }, limit: 1, overrideAccess: true })).docs[0]?.id
    ?? (await payload.create({ collection: 'comps-barangays', data: { name: `Other ${run}`, city: other.id, psgcCode: `8${Date.now()}`.slice(0, 10), retired: false }, overrideAccess: true })).id
  const place = (name: string, kind: 'Subdivision' | 'Zone') =>
    payload.create({ collection: 'comps-locations', data: { name, kind, city: ids.cdo, ...(kind === 'Subdivision' ? { barangay: ids.brgy } : {}), lat: 8.489, lng: 124.662, sortOrder: 9100, hidden: false, version: 1 }, overrideAccess: true })
  ids.sub = (await place(`Listing Estates ${run}`, 'Subdivision')).id
  ids.zone = (await place(`Listing Road ${run}`, 'Zone')).id
  const type = (name: string, form: 'lot' | 'house' | 'condo') =>
    payload.create({ collection: 'comps-property-types', data: { name, form, category: 'Residential', sortOrder: 9100, hidden: false, version: 1 }, overrideAccess: true })
  ids.lot = (await type(`L lot ${run}`, 'lot')).id
  ids.house = (await type(`L house ${run}`, 'house')).id
  ids.condo = (await type(`L condo ${run}`, 'condo')).id
  ids.phase = (await payload.create({ collection: 'comps-phases', data: { place: ids.sub, name: 'Phase 1', sortOrder: 1 }, overrideAccess: true })).id
  ids.otherPhase = (await payload.create({ collection: 'comps-phases', data: { place: ids.zone, name: 'Phase 9', sortOrder: 1 }, overrideAccess: true })).id
})

afterAll(async () => {
  // The purge path: History deletes only with zeta.purge on; children before the listings.
  if (listings.length || deals.length) {
    const L = sql.join(listings.map((i) => sql`${i}`), sql`, `)
    await tx(
      sql`SELECT set_config('zeta.purge', 'on', true)`,
      sql`DELETE FROM "cms"."comps_deals" WHERE "listing_id" IN (${L})${deals.length ? sql` OR "id" IN (${sql.join(deals.map((i) => sql`${i}`), sql`, `)})` : sql``}`,
      sql`DELETE FROM "cms"."comps_listing_history" WHERE "listing_id" IN (${L})`,
      sql`DELETE FROM "cms"."comps_listing_periods" WHERE "listing_id" IN (${L})`,
      sql`DELETE FROM "cms"."comps_listing_photos" WHERE "listing_id" IN (${L})`,
      sql`DELETE FROM "cms"."comps_listing_documents" WHERE "listing_id" IN (${L})`,
      sql`DELETE FROM "cms"."comps_listings" WHERE "id" IN (${L})`,
    )
  }
  for (const id of [ids.phase, ids.otherPhase]) await payload.delete({ collection: 'comps-phases', id, overrideAccess: true }).catch(() => undefined)
  for (const id of [ids.sub, ids.zone]) await payload.delete({ collection: 'comps-locations', id, overrideAccess: true }).catch(() => undefined)
  for (const id of [ids.lot, ids.house, ids.condo]) await payload.delete({ collection: 'comps-property-types', id, overrideAccess: true }).catch(() => undefined)
  await payload.delete({ collection: 'users', id: user.id, overrideAccess: true }).catch(() => undefined)
})

describe('listing codes (DATA-007, always-true rule 10)', () => {
  it('fills ZTP codes from the sequence, records them, and never changes or reuses one', async () => {
    const a = await add()
    const b = await add()
    const [ra] = await rows(sql`SELECT "code", "created_on" FROM "cms"."comps_listings" WHERE "id" = ${a}`)
    const [rb] = await rows(sql`SELECT "code" FROM "cms"."comps_listings" WHERE "id" = ${b}`)
    expect(ra.code).toMatch(/^ZTP\d{4,}$/)
    expect(Number(String(rb.code).slice(3))).toBeGreaterThan(Number(String(ra.code).slice(3)))
    expect(ra.created_on).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect(await rows(sql`SELECT 1 FROM "cms"."comps_listing_codes_used" WHERE "code" = ${ra.code}`)).toHaveLength(1)
    expect(await failure(tx(set(a, { code: 'ZTP1' })))).toContain('listing_code_never_changes')
    // A code given once is never given again, even after its listing is gone.
    expect(await failure(tx(insertListing(base({ code: String(ra.code) }))))).toMatch(/duplicate key|unique/)
    expect(await failure(tx(insertListing(base({ code: 'ztp-lower' }))))).toContain('comps_listings_code_chars')
  })
})

describe('the status machine (DATA-004, always-true rules 7 and 8)', () => {
  it('a new listing starts as Draft or Active only', async () => {
    expect(await failure(tx(insertListing(base({ status: 'Reserved', date_listed: '2026-10-01', reserved_on: '2026-10-02' }))))).toContain('status_change_not_allowed')
  })

  it('refuses a change not in the table (Off to Reserved) and allows Active to Reserved with one History line', async () => {
    const id = await add({}, true)
    await tx(set(id, { status: 'Reserved', reserved_on: '2026-10-05' }), historyLine(id))
    await tx(set(id, { status: 'Off', reserved_on: null, off_reason: 'Other', off_on: '2026-10-06' }), historyLine(id), sql`UPDATE "cms"."comps_listing_periods" SET "ended_on" = '2026-10-06', "end_reason" = 'off_market' WHERE "listing_id" = ${id}`)
    expect(await failure(tx(set(id, { status: 'Reserved', off_reason: null, off_on: null, reserved_on: '2026-10-07' }), historyLine(id)))).toContain('status_change_not_allowed (Off to Reserved)')
  })

  it('a status change needs exactly one History line of kind status in the same transaction', async () => {
    const id = await add({}, true)
    expect(await failure(tx(set(id, { status: 'Reserved', reserved_on: '2026-10-05' })))).toContain('one_history_line_per_status_change')
    expect(await failure(tx(set(id, { status: 'Reserved', reserved_on: '2026-10-05' }), historyLine(id), historyLine(id)))).toContain('one_history_line_per_status_change')
    expect(await failure(tx(set(id, { status: 'Reserved', reserved_on: '2026-10-05' }), historyLine(id, 'price')))).toContain('one_history_line_per_status_change')
    await tx(set(id, { status: 'Reserved', reserved_on: '2026-10-05' }), historyLine(id))
  })

  it('a Closed listing keeps its mode', async () => {
    const id = await add({}, true)
    await tx(
      set(id, { status: 'Closed', closed_price: 9_000_000, closed_on: '2026-10-20' }),
      historyLine(id),
      sql`UPDATE "cms"."comps_listing_periods" SET "ended_on" = '2026-10-20', "end_reason" = 'sold' WHERE "listing_id" = ${id}`,
    )
    expect(await failure(tx(set(id, { mode: 'Rent' })))).toContain('closed_listing_mode_frozen')
  })
})

describe('status-tied and date checks (DATA-005, always-true rule 6)', () => {
  it('an Active listing has no sold price, off-market reason or reserved date', async () => {
    const id = await add({}, true)
    expect(await failure(tx(set(id, { closed_price: 5_000_000 })))).toContain('comps_listings_closed_fields')
    expect(await failure(tx(set(id, { off_reason: 'Other' })))).toContain('comps_listings_off_fields')
    expect(await failure(tx(set(id, { reserved_on: '2026-10-03' })))).toContain('comps_listings_reserved_on')
  })

  it('sold and off-market dates are never before the date listed; agreement end never before signed', async () => {
    const id = await add({}, true)
    expect(
      await failure(tx(set(id, { status: 'Closed', closed_price: 9_000_000, closed_on: '2026-09-30' }), historyLine(id), sql`UPDATE "cms"."comps_listing_periods" SET "ended_on" = '2026-10-01', "end_reason" = 'sold' WHERE "listing_id" = ${id}`)),
    ).toContain('comps_listings_closed_after_listed')
    expect(await failure(tx(set(id, { agreement_signed_on: '2026-10-10', agreement_ends_on: '2026-10-09' })))).toContain('comps_listings_agreement_dates')
  })

  it('no date is after today in Manila', async () => {
    const [t] = await rows(sql`SELECT ("cms"."comps_manila_today"() + 1)::text AS d`)
    expect(await failure(tx(insertListing(base({ date_listed: String(t.d), date_listed_by_hand: true }))))).toContain('listing_date_in_future')
  })

  it('a pin is both or neither, inside the Philippines (DATA-018)', async () => {
    expect(await failure(tx(insertListing(base({ lat: 124.66, lng: 8.48 }))))).toContain('comps_listings_pin')
    expect(await failure(tx(insertListing(base({ lat: 8.48, lng: null }))))).toContain('comps_listings_pin_pair')
  })

  it('a Draft has no date listed unless set by hand; a published listing has one', async () => {
    expect(await failure(tx(insertListing(base({ date_listed: '2026-10-01' }))))).toContain('comps_listings_draft_listed')
    await add({ date_listed: '2026-10-01', date_listed_by_hand: true })
  })
})

describe('fields fit the type, the place and its city (02 §4 listings_guard 4)', () => {
  it('a lot has no bedrooms; a house has no frontage; a condo has no lot area', async () => {
    expect(await failure(tx(insertListing(base({ beds: 3 }))))).toContain('listing_field_does_not_fit_type')
    expect(await failure(tx(insertListing(base({ property_type_id: ids.house, frontage: 12 }))))).toContain('listing_field_does_not_fit_type')
    expect(await failure(tx(insertListing(base({ property_type_id: ids.condo, lot_area: 200 }))))).toContain('listing_field_does_not_fit_type')
    expect(await failure(tx(insertListing(base({ property_type_id: ids.condo, parking: 0, parking_included: 'Included' }))))).toContain('listing_field_does_not_fit_type')
    await add({ property_type_id: ids.house, beds: 7, baths: 3, lot_area: 300, storeys: 2 })
  })

  it('a Subdivision listing has no barangay; an Area one takes a barangay of its city; a phase belongs to the place', async () => {
    expect(await failure(tx(insertListing(base({ barangay_id: ids.brgy }))))).toContain('listing_barangay_does_not_fit_place')
    expect(await failure(tx(insertListing(base({ place_id: ids.zone, barangay_id: ids.otherBrgy, frontage: 20 }))))).toContain('listing_barangay_does_not_fit_place')
    await add({ place_id: ids.zone, barangay_id: ids.brgy, frontage: 20 })
    expect(await failure(tx(insertListing(base({ phase_id: ids.otherPhase }))))).toContain('listing_phase_does_not_fit_place')
    await add({ phase_id: ids.phase })
  })

  it('a type used by a live listing keeps its form (decision 21)', async () => {
    await add({ property_type_id: ids.condo, area: 40 })
    expect(await failure(tx(sql`UPDATE "cms"."comps_property_types" SET "form" = 'lot' WHERE "id" = ${ids.condo}`))).toContain('its form is locked')
  })
})

describe('trash changes nothing else (DATA-010, always-true rule 9) and versions (DATA-002)', () => {
  it('a delete or restore that also changes a field is refused; a pure one bumps the version only', async () => {
    const id = await add({ title: 'Before' }, true)
    expect(await failure(tx(set(id, { deleted_at: new Date().toISOString(), title: 'After' })))).toContain('listing_trash_changes_nothing_else')
    const before = (await rows(sql`SELECT * FROM "cms"."comps_listings" WHERE "id" = ${id}`))[0]
    await tx(set(id, { deleted_at: new Date().toISOString() }))
    await tx(set(id, { deleted_at: null }))
    const after = (await rows(sql`SELECT * FROM "cms"."comps_listings" WHERE "id" = ${id}`))[0]
    const strip = (r: Record<string, unknown>) => ({ ...r, version: 0, updated_at: 0 })
    expect(strip(after)).toEqual(strip(before))
    expect(Number(after.version)).toBe(Number(before.version) + 2)
  })
})

describe('History is append-only (DATA-008)', () => {
  it('refuses update and delete, except a delete during the purge', async () => {
    const id = await add()
    await tx(historyLine(id, 'created'))
    const [h] = await rows(sql`SELECT "id", "txid", "entered_on" FROM "cms"."comps_listing_history" WHERE "listing_id" = ${id}`)
    expect(Number(h.txid)).toBeGreaterThan(0)
    expect(h.entered_on).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect(await failure(tx(sql`UPDATE "cms"."comps_listing_history" SET "text" = 'changed' WHERE "id" = ${h.id}`))).toContain('history_is_append_only')
    expect(await failure(tx(sql`DELETE FROM "cms"."comps_listing_history" WHERE "id" = ${h.id}`))).toContain('history_is_append_only')
    await tx(sql`SELECT set_config('zeta.purge', 'on', true)`, sql`DELETE FROM "cms"."comps_listing_history" WHERE "id" = ${h.id}`)
  })

  it('lets a deleted user go: only created_by set to null passes (v2 M9 pass)', async () => {
    const id = await add()
    const other = await payload.create({ collection: 'users', data: { email: `${run}-gone@example.test`, password: `pw-${run}-gone-long`, roles: ['comps-admin'] }, overrideAccess: true })
    await tx(sql`INSERT INTO "cms"."comps_listing_history" ("listing_id", "kind", "text", "created_by_id") VALUES (${id}, 'status', ${'By a user who leaves'}, ${other.id})`)
    const [h] = await rows(sql`SELECT "id" FROM "cms"."comps_listing_history" WHERE "listing_id" = ${id} AND "created_by_id" = ${other.id}`)
    // Moving the line to another user, or nulling it together with another change, is still refused.
    expect(await failure(tx(sql`UPDATE "cms"."comps_listing_history" SET "created_by_id" = ${user.id} WHERE "id" = ${h.id}`))).toContain('history_is_append_only')
    expect(await failure(tx(sql`UPDATE "cms"."comps_listing_history" SET "created_by_id" = NULL, "text" = 'x' WHERE "id" = ${h.id}`))).toContain('history_is_append_only')
    await payload.delete({ collection: 'users', id: other.id, overrideAccess: true })
    const [after] = await rows(sql`SELECT "created_by_id", "text" FROM "cms"."comps_listing_history" WHERE "id" = ${h.id}`)
    expect(after).toEqual({ created_by_id: null, text: 'By a user who leaves' })
  })
})

describe('market periods (DATA-009, always-true rule 5)', () => {
  it('an Active listing needs exactly one open period from its date listed, checked at commit', async () => {
    expect(await failure(tx(insertListing(base({ status: 'Active', date_listed: '2026-10-01' }))))).toContain('listing_periods_shape')
    expect(
      await failure(db().transaction(async (t) => {
        const [l] = (await t.execute(insertListing(base({ status: 'Active', date_listed: '2026-10-01' })))).rows
        await t.execute(insertPeriod({ listing_id: Number(l.id), started_on: '2026-10-02' }))
      })),
    ).toContain('listing_periods_shape')
  })

  it('a Draft has none; periods never overlap or end before they start; one open at most', async () => {
    const draft = await add()
    expect(await failure(tx(insertPeriod({ listing_id: draft, started_on: '2026-10-01' })))).toContain('listing_periods_shape')
    const id = await add({}, true)
    expect(await failure(tx(insertPeriod({ listing_id: id, started_on: '2026-10-03' })))).toMatch(/one_open_idx|duplicate key/)
    expect(await failure(tx(insertPeriod({ listing_id: id, started_on: '2026-10-03', ended_on: '2026-10-02', end_reason: 'off_market' })))).toContain('comps_listing_periods_order')
    expect(await failure(tx(insertPeriod({ listing_id: id, started_on: '2026-10-03', ended_on: '2026-10-04', end_reason: 'off_market' })))).toContain('listing_periods_overlap')
  })

  it('listed 1 Oct, off 15 Oct, back 27 Oct, sold 10 Nov: two periods, 28 days to sell', async () => {
    const id = await add({ date_listed: '2026-10-01' }, true)
    await tx(
      set(id, { status: 'Off', off_reason: 'Other', off_on: '2026-10-15' }), historyLine(id),
      sql`UPDATE "cms"."comps_listing_periods" SET "ended_on" = '2026-10-15', "end_reason" = 'off_market' WHERE "listing_id" = ${id}`,
    )
    await tx(set(id, { status: 'Active', off_reason: null, off_on: null }), historyLine(id), insertPeriod({ listing_id: id, started_on: '2026-10-27' }))
    await tx(
      set(id, { status: 'Closed', closed_price: 9_000_000, closed_on: '2026-11-10' }), historyLine(id),
      sql`UPDATE "cms"."comps_listing_periods" SET "ended_on" = '2026-11-10', "end_reason" = 'sold' WHERE "listing_id" = ${id} AND "ended_on" IS NULL`,
    )
    const p = await rows(sql`SELECT "started_on", "ended_on" FROM "cms"."comps_listing_periods" WHERE "listing_id" = ${id} ORDER BY "started_on"`)
    expect(p).toEqual([{ started_on: '2026-10-01', ended_on: '2026-10-15' }, { started_on: '2026-10-27', ended_on: '2026-11-10' }])
    const [d] = await rows(sql`SELECT "cms"."comps_days_to_sell"(${id}) AS n`)
    expect(Number(d.n)).toBe(28)
  })
})

describe('photos (DATA-012)', () => {
  const photo = (listing: number, position: number) =>
    sql`INSERT INTO "cms"."comps_listing_photos" ("listing_id", "position", "storage_key", "width", "height", "bytes", "content_type", "original_name")
        VALUES (${listing}, ${position}, ${`listing-photos/${run}/${listing}/${position}-${Math.random()}`}, 800, 600, 1000, 'image/jpeg', 'a.jpg') RETURNING "id"`
  it('positions 0 to 19, one live photo per position, at most 20', async () => {
    const id = await add()
    for (let i = 0; i < 20; i++) await tx(photo(id, i))
    // The 21st is refused (the count trigger runs before the position check).
    expect(await failure(tx(photo(id, 20)))).toMatch(/max_20|comps_listing_photos_position/)
    expect(await failure(tx(photo(id, 3)))).toMatch(/position_idx|duplicate key|max_20/)
    const [p] = await rows(sql`SELECT "id" FROM "cms"."comps_listing_photos" WHERE "listing_id" = ${id} AND "position" = 19`)
    await tx(sql`UPDATE "cms"."comps_listing_photos" SET "deleted_at" = now() WHERE "id" = ${p.id}`)
    await tx(photo(id, 19))
    expect(await failure(tx(sql`UPDATE "cms"."comps_listing_photos" SET "deleted_at" = NULL WHERE "id" = ${p.id}`))).toMatch(/max_20|position_idx|duplicate key/)
  })

  it('a document slot is one of the five', async () => {
    const id = await add()
    expect(
      await failure(tx(sql`INSERT INTO "cms"."comps_listing_documents" ("listing_id", "slot", "file_name", "bytes", "detected_type", "storage_key") VALUES (${id}, 'receipt', 'a.pdf', 10, 'application/pdf', ${`d-${run}-1`})`)),
    ).toMatch(/invalid input value for enum/)
    const [d] = await tx(sql`INSERT INTO "cms"."comps_listing_documents" ("listing_id", "file_name", "bytes", "detected_type", "storage_key") VALUES (${id}, 'a.pdf', 10, 'application/pdf', ${`d-${run}-2`}) RETURNING "slot", "uploaded_on"`)
    expect(d.slot).toBe('other')
    expect(d.uploaded_on).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  })
})

describe('closed deals made from listings (DATA-006, DATA-013, always-true rules 3 and 4)', () => {
  /** A sold sale listed 1 Oct and sold 20 Oct at 9,000,000 (19 days to sell). */
  async function sold(): Promise<number> {
    const id = await add({ date_listed: '2026-10-01' }, true)
    await tx(
      set(id, { status: 'Closed', closed_price: 9_000_000, closed_on: '2026-10-20' }), historyLine(id),
      sql`UPDATE "cms"."comps_listing_periods" SET "ended_on" = '2026-10-20', "end_reason" = 'sold' WHERE "listing_id" = ${id}`,
    )
    return id
  }
  const deal = (listing: number, r: Row = {}) => {
    const d: Row = { listing_id: listing, location_id: ids.sub, property_type_id: ids.lot, area: 300, price: 9_000_000, date_sold: '2026-10-20', lat: 8.489, lng: 124.662, details: 'B1 L1', dom: 19, corner: false, version: 1, ...r }
    return sql`INSERT INTO "cms"."comps_deals" (${cols(d)}) VALUES (${vals(d)}) RETURNING "id"`
  }
  const keep = (r: Record<string, unknown>[]) => {
    deals.push(Number(r[0].id))
    return Number(r[0].id)
  }

  it('a deal matching its sold listing saves; one that does not match is refused at commit', async () => {
    const id = await sold()
    expect(await failure(tx(deal(id, { price: 8_000_000 })))).toContain('deal_matches_listing')
    expect(await failure(tx(deal(id, { dom: 5 })))).toContain('deal_matches_listing')
    keep(await tx(deal(id)))
  })

  it('a second live deal for one listing is refused (unique)', async () => {
    const id = await sold()
    keep(await tx(deal(id)))
    expect(await failure(tx(deal(id)))).toMatch(/listing_live_idx|duplicate key/)
  })

  it('a deal cannot point to a listing that is not sold', async () => {
    const id = await add({}, true)
    expect(await failure(tx(deal(id, { date_sold: '2026-10-02', dom: 1 })))).toContain('deal_matches_listing')
  })

  it("its place, type, area and pin are the listing's while it is Closed (DATA-013)", async () => {
    const id = await sold()
    const d = keep(await tx(deal(id)))
    expect(await failure(tx(sql`UPDATE "cms"."comps_deals" SET "area" = 320 WHERE "id" = ${d}`))).toContain('deal_listing_facts_locked')
    expect(await failure(tx(sql`UPDATE "cms"."comps_deals" SET "date_sold" = '2026-09-01' WHERE "id" = ${d}`))).toContain('deal_sold_before_listed')
    // Price and date follow the listing in the same transaction (S18).
    await tx(
      sql`UPDATE "cms"."comps_deals" SET "price" = 8800000 WHERE "id" = ${d}`,
      set(id, { closed_price: 8_800_000 }),
    )
    // A trash that also changes the price is refused; a pure trash is fine.
    expect(await failure(tx(sql`UPDATE "cms"."comps_deals" SET "deleted_at" = now(), "price" = 1000000 WHERE "id" = ${d}`))).toContain('deal_trash_changes_nothing_else')
  })

  it('Reopen soft-deletes the live deal in the same transaction (S11)', async () => {
    const id = await sold()
    const d = keep(await tx(deal(id)))
    expect(
      await failure(tx(set(id, { status: 'Active', closed_price: null, closed_on: null }), historyLine(id), insertPeriod({ listing_id: id, started_on: '2026-10-25' }))),
    ).toContain('deal_matches_listing')
    const [{ today }] = await rows(sql`SELECT "cms"."comps_manila_today"()::text AS today`)
    await tx(
      set(id, { status: 'Active', closed_price: null, closed_on: null }), historyLine(id),
      insertPeriod({ listing_id: id, started_on: String(today) }),
      sql`UPDATE "cms"."comps_deals" SET "deleted_at" = now(), "deleted_reason" = 'reopened' WHERE "id" = ${d}`,
    )
  })
})
