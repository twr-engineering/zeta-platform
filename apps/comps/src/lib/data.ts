/**
 * Comps data access on the Payload Local API (Tier 1, client-apps/comps.md C2): bootstrap,
 * the deal and Settings JSON shapes (app PRD §14.3–14.4) and every Settings write with its
 * rules. Not `server-only`, so the seed scripts and the database tests can call it directly;
 * route handlers stay thin wrappers. Every call runs as the signed-in user with
 * `overrideAccess: false`, so collection access still applies.
 */
import type { Payload, PayloadRequest, Where } from 'payload'
import type { CompsCity, CompsDeal, CompsLocation, CompsPropertyType, User } from '@zeta/cms-config/types'

import type { ApiErrorCode } from './api-codes'
import type { ListingJSON } from './data-listings'
import { DEAL_INPUT_KEYS, LEGACY_TYPE, buildRecord, checkDeal, inputShapeOk, refKey, type DealInput, type DupCandidate, type TypeInfo } from './deals'
import { manilaISO } from './format'
import { SAMPLE_DIR, importPsgc, looseName, readPsgcDir } from './psgc'
import {
  CATEGORIES,
  DEFAULT_CITIES,
  DEFAULT_LOCATIONS,
  DEFAULT_TYPES,
  FORMS,
  ICON_KEYS,
  KINDS,
  SETTINGS_COPY,
  bandOf,
  checkPlace,
  checkType,
  cleanName,
  parsePin,
  round6,
  splitPhases,
  type Category,
  type Form,
  type Kind,
  type PlaceInput,
  type TypeIcon,
} from './settings'

export type Ctx = { payload: Payload; user: User }

export type PhaseJSON = { id: number; name: string; removed: boolean }
export type BarangayJSON = { id: number; name: string }
export type CityJSON = {
  id: number
  name: string
  province: string | null
  region: string
  inForms: boolean
  usedForComps: boolean
  retired: boolean
  sortOrder: number
  version: number
  barangays: BarangayJSON[]
}
/** `GET /api/cities?all=1` rows: every PSGC city, without barangays. */
export type CityListJSON = Omit<CityJSON, 'barangays' | 'sortOrder' | 'retired'>
export type LocationJSON = {
  id: number
  name: string
  kind: Kind
  cityId: number
  barangayId: number | null
  lat: number
  lng: number
  hidden: boolean
  sortOrder: number
  version: number
  phases: PhaseJSON[]
  dealCount: number
  listingCount: number
}
export type TypeJSON = {
  id: number
  name: string
  form: Form
  category: Category
  icon: TypeIcon | null
  hidden: boolean
  sortOrder: number
  version: number
  dealCount: number
  listingCount: number
}
export type DealJSON = ReturnType<typeof serializeDeal>
export type BootstrapCore = {
  user: { id: number; name: string; email: string }
  cities: CityJSON[]
  locations: LocationJSON[]
  types: TypeJSON[]
  deals: DealJSON[]
  /** Names of the accounts that entered deals, for the panel's "Added by" (P30). */
  people: { id: number; name: string }[]
}
/** The whole start-up answer (v2 part 03 §3): the core plus listings and the Manila day. */
export type BootstrapJSON = BootstrapCore & { listings: ListingJSON[]; today: string }

/** A failed rule: the API answers with this code, exact UI copy and (for 422) the field. */
/** `current`: the row as saved now, sent with a deal's 409 `version_conflict` (v2 part 03 §7). */
export type Fail = { error: ApiErrorCode; message?: string; field?: string; current?: unknown; extra?: Record<string, unknown> }
export const isFail = (x: unknown): x is Fail => !!x && typeof x === 'object' && 'error' in x

export type Req = Partial<PayloadRequest>
export const as = (ctx: Ctx, req?: Req) => ({ user: ctx.user, overrideAccess: false as const, ...(req ? { req } : {}) })

export const relId = (v: unknown): number | null => (v && typeof v === 'object' ? ((v as { id: number }).id ?? null) : typeof v === 'number' ? v : null)

const locJSON = (l: CompsLocation, phases: PhaseJSON[], dealCount: number, listingCount = 0): LocationJSON => ({
  id: l.id,
  name: l.name,
  kind: l.kind,
  cityId: relId(l.city)!,
  barangayId: relId(l.barangay),
  lat: Number(l.lat),
  lng: Number(l.lng),
  hidden: !!l.hidden,
  sortOrder: l.sortOrder,
  version: Number(l.version),
  phases,
  dealCount,
  listingCount,
})
const typeJSON = (t: CompsPropertyType, dealCount: number, listingCount = 0): TypeJSON => ({
  id: t.id,
  name: t.name,
  form: t.form,
  category: t.category,
  icon: (t.icon as TypeIcon | null | undefined) ?? null,
  hidden: !!t.hidden,
  sortOrder: t.sortOrder,
  version: Number(t.version),
  dealCount,
  listingCount,
})
const cityJSON = (c: CompsCity, barangays: BarangayJSON[]): CityJSON => ({
  id: c.id,
  name: c.name,
  province: c.province ?? null,
  region: c.region,
  inForms: !!c.inForms,
  usedForComps: !!c.usedForComps,
  retired: !!c.retired,
  sortOrder: c.sortOrder,
  version: Number(c.version),
  barangays,
})

/** The deal object of §14.3. Legacy names have no id and no kind; a legacy type prices as a Residential house. */
export function serializeDeal(d: CompsDeal, locs: Map<number, LocationJSON>, types: Map<number, TypeJSON>) {
  const loc = locs.get(relId(d.location) ?? -1)
  const type = types.get(relId(d.propertyType) ?? -1)
  const phaseId = relId(d.phase)
  const phase = phaseId === null ? null : (loc?.phases.find((p) => p.id === phaseId) ?? null)
  const area = Number(d.area)
  const price = Number(d.price)
  const num = (v: number | null | undefined) => (v === null || v === undefined ? null : Number(v))
  return {
    id: d.id,
    location: loc ? { id: loc.id, name: loc.name, kind: loc.kind as Kind | '' } : { id: null, name: d.legacyLocationName ?? '', kind: '' as const },
    type: type
      ? { id: type.id, name: type.name, form: type.form, category: type.category }
      : { id: null, name: d.legacyTypeName ?? '', form: 'house' as Form, category: 'Residential' as Category },
    area,
    lotArea: num(d.lotArea),
    phase: phase ? { id: phase.id, name: phase.name } : null,
    price,
    // Exact: rounding here and again in peso() would show ₱36,504 for 36,503.497 (D.5 L12).
    pp: price / area,
    band: bandOf(area),
    date: d.dateSold,
    lat: Number(d.lat),
    lng: Number(d.lng),
    details: d.details ?? null,
    code: d.code ?? null,
    link: d.link ?? null,
    note: d.note ?? null,
    frontage: num(d.frontage),
    corner: !!d.corner,
    view: d.view ?? null,
    terrain: d.terrain ?? null,
    cond: d.cond ?? null,
    year: num(d.yearBuilt),
    floor: num(d.floor),
    furn: d.furn ?? null,
    beds: num(d.beds),
    baths: num(d.baths),
    parking: num(d.parking),
    parkIncl: d.parkIncl ?? null,
    storeys: num(d.storeys),
    fin: d.fin ?? null,
    asking: num(d.asking),
    dom: num(d.dom),
    createdAt: d.createdAt,
    createdBy: relId(d.createdBy),
    updatedAt: d.editedAt ?? d.updatedAt,
    updatedBy: relId(d.editedBy),
    version: Number(d.version ?? 1),
  }
}

async function allDeals(ctx: Ctx, req?: Req): Promise<CompsDeal[]> {
  const res = await ctx.payload.find({ collection: 'comps-deals', depth: 0, pagination: false, sort: ['-dateSold', '-createdAt'], ...as(ctx, req) })
  return res.docs
}

/** Locations and types in Settings order, each with its non-deleted deal count. */
/**
 * Settings in Settings order, each place and type with its non-deleted deal count. Cities: only
 * those in forms, used for comps or holding a place (v2 part 03 §3), each with its barangays
 * (not retired, plus any a place still uses).
 */
export async function loadSettings(ctx: Ctx, deals?: CompsDeal[], req?: Req) {
  const [locs, types, phases, ds] = await Promise.all([
    ctx.payload.find({ collection: 'comps-locations', depth: 0, pagination: false, sort: 'sortOrder', ...as(ctx, req) }),
    ctx.payload.find({ collection: 'comps-property-types', depth: 0, pagination: false, sort: 'sortOrder', ...as(ctx, req) }),
    ctx.payload.find({ collection: 'comps-phases', depth: 0, pagination: false, sort: ['sortOrder', 'id'], ...as(ctx, req) }),
    deals ? Promise.resolve(deals) : allDeals(ctx, req),
  ])
  const byLoc = new Map<number, number>()
  const byType = new Map<number, number>()
  for (const d of ds) {
    const l = relId(d.location)
    const t = relId(d.propertyType)
    if (l !== null) byLoc.set(l, (byLoc.get(l) ?? 0) + 1)
    if (t !== null) byType.set(t, (byType.get(t) ?? 0) + 1)
  }
  // Live listings per place and type (v2 part 03 §3 `listingCount`).
  const ls = await ctx.payload.find({ collection: 'comps-listings', depth: 0, pagination: false, select: { place: true, propertyType: true }, ...as(ctx, req) })
  const lByLoc = new Map<number, number>()
  const lByType = new Map<number, number>()
  for (const l of ls.docs) {
    const a = relId(l.place)
    const b = relId(l.propertyType)
    if (a !== null) lByLoc.set(a, (lByLoc.get(a) ?? 0) + 1)
    if (b !== null) lByType.set(b, (lByType.get(b) ?? 0) + 1)
  }
  const phasesOf = new Map<number, PhaseJSON[]>()
  for (const p of phases.docs) {
    const place = relId(p.place)!
    phasesOf.set(place, [...(phasesOf.get(place) ?? []), { id: p.id, name: p.name, removed: !!p.removedAt }])
  }
  const placeCities = [...new Set(locs.docs.map((l) => relId(l.city)!))]
  const usedBrgys = locs.docs.map((l) => relId(l.barangay)).filter((x): x is number => x !== null)
  const cities = await ctx.payload.find({
    collection: 'comps-cities',
    depth: 0,
    pagination: false,
    sort: ['sortOrder', 'name'],
    where: { or: [{ inForms: { equals: true } }, { usedForComps: { equals: true } }, ...(placeCities.length ? [{ id: { in: placeCities } }] : [])] },
    ...as(ctx, req),
  })
  const brgys = cities.docs.length
    ? await ctx.payload.find({
        collection: 'comps-barangays',
        depth: 0,
        pagination: false,
        sort: 'name',
        select: { name: true, city: true, retired: true },
        where: {
          and: [
            { city: { in: cities.docs.map((c) => c.id) } },
            { or: [{ retired: { equals: false } }, ...(usedBrgys.length ? [{ id: { in: usedBrgys } }] : [])] },
          ],
        },
        ...as(ctx, req),
      })
    : { docs: [] }
  const brgysOf = new Map<number, BarangayJSON[]>()
  for (const b of brgys.docs) {
    const city = relId(b.city)!
    brgysOf.set(city, [...(brgysOf.get(city) ?? []), { id: b.id, name: b.name }])
  }
  return {
    cities: cities.docs.map((c) => cityJSON(c, brgysOf.get(c.id) ?? [])),
    locations: locs.docs.map((l) => locJSON(l, phasesOf.get(l.id) ?? [], byLoc.get(l.id) ?? 0, lByLoc.get(l.id) ?? 0)),
    types: types.docs.map((t) => typeJSON(t, byType.get(t.id) ?? 0, lByType.get(t.id) ?? 0)),
  }
}

/** GET /api/bootstrap (v2 part 03 §3): everything the app needs at start. */
export async function loadBootstrap(ctx: Ctx): Promise<BootstrapCore> {
  const deals = await allDeals(ctx)
  const { cities, locations, types } = await loadSettings(ctx, deals)
  const L = new Map(locations.map((l) => [l.id, l]))
  const T = new Map(types.map((t) => [t.id, t]))
  // Names only, of the accounts that entered deals: a Comps user cannot read other users (P30).
  const ids = [...new Set(deals.map((d) => relId(d.createdBy)).filter((x): x is number => x !== null))]
  const people = ids.length
    ? (await ctx.payload.find({ collection: 'users', depth: 0, pagination: false, select: { name: true }, where: { id: { in: ids } }, overrideAccess: true })).docs.map((u) => ({
        id: u.id,
        name: u.name || '',
      }))
    : []
  return {
    user: { id: ctx.user.id, name: ctx.user.name || 'Jong', email: ctx.user.email },
    cities,
    locations,
    types,
    deals: deals.map((d) => serializeDeal(d, L, T)),
    people: people.filter((p) => p.name),
  }
}


// ---------- transactions ----------

/** One transaction per Settings write (§14.4). Rolls back on a thrown error or a returned Fail. */
export async function inTx<T>(payload: Payload, fn: (req: Req) => Promise<T | Fail>): Promise<T | Fail> {
  const transactionID = await payload.db.beginTransaction()
  if (!transactionID) return fn({})
  const req: Req = { transactionID }
  try {
    const out = await fn(req)
    if (isFail(out)) await payload.db.rollbackTransaction(transactionID)
    else await payload.db.commitTransaction(transactionID)
    return out
  } catch (e) {
    await payload.db.rollbackTransaction(transactionID)
    throw e
  }
}

/**
 * The case-insensitive unique index (comps migration) caught a race the pre-check missed.
 * Payload's Postgres adapter turns error 23505 into a ValidationError "Value must be unique".
 */
export const isUniqueViolation = (e: unknown): boolean => {
  const o = (x: unknown) => (x && typeof x === 'object' ? (x as Record<string, unknown>) : {})
  const err = o(e)
  const errors = o(err.data).errors
  return (
    err.code === '23505' ||
    o(err.cause).code === '23505' ||
    (Array.isArray(errors) && errors.some((x) => /unique/i.test(String(o(x).message ?? ''))))
  )
}

const dealCount = async (ctx: Ctx, req: Req, field: 'location' | 'propertyType', id: number) =>
  (await ctx.payload.count({ collection: 'comps-deals', where: { [field]: { equals: id } }, ...as(ctx, req) })).totalDocs

/**
 * Listings that use a place or type, deleted ones too: a listing keeps its place and type in the
 * trash (Undo restores it whole), so a place or type with any listing cannot be deleted.
 */
const listingCount = async (ctx: Ctx, req: Req, field: 'place' | 'propertyType', id: number) =>
  (await ctx.payload.count({ collection: 'comps-listings', where: { [field]: { equals: id } }, trash: true, ...as(ctx, req) })).totalDocs

const nextSort = (rows: { sortOrder: number }[]) => rows.reduce((m, r) => Math.max(m, r.sortOrder), 0) + 1


// ---------- version locks (v2 part 03 §9, PLATFORM.md P19) ----------

type Drz = { execute: (q: string) => Promise<{ rows: Record<string, unknown>[] }> }
type VersionedTable = 'comps_locations' | 'comps_property_types' | 'comps_cities' | 'comps_deals' | 'comps_listings'

/**
 * Locks the row for the rest of the transaction (`select … for update` on the transaction's own
 * connection) and returns its version, or null when there is no such row. The version itself is
 * raised by a database trigger on every update.
 */
export async function lockVersion(payload: Payload, req: Req, table: VersionedTable, id: number): Promise<number | null> {
  const adapter = payload.db as unknown as { sessions: Record<string, { db: Drz } | undefined>; drizzle: Drz }
  const db = (req.transactionID !== undefined ? adapter.sessions[String(req.transactionID)]?.db : undefined) ?? adapter.drizzle
  const res = await db.execute(`select "version" from "cms"."${table}" where "id" = ${Math.trunc(id)} for update`)
  return res.rows[0] ? Number(res.rows[0].version) : null
}

const conflict: Fail = { error: 'version_conflict', message: SETTINGS_COPY.conflict }

// ---------- body parsing (shape only; rules come after) ----------

type Body = Partial<Record<string, unknown>>
const bad: Fail = { error: 'bad_request' }
const BAD = Symbol('bad')
const str = (v: unknown) => (typeof v === 'string' ? v : v === undefined ? undefined : null)
const obj = (v: unknown): Body | null => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Body) : null)
/** An id the browser sends: a positive integer (or its digits), null/'' for none. */
const idOf = (v: unknown): number | null | undefined | typeof BAD =>
  v === undefined ? undefined : v === null || v === '' ? null : typeof v === 'number' && Number.isInteger(v) && v > 0 ? v : typeof v === 'string' && /^\d{1,12}$/.test(v) ? Number(v) : BAD
const strList = (v: unknown): string[] | null => (v === undefined ? [] : Array.isArray(v) && v.every((x) => typeof x === 'string') ? (v as string[]) : null)
const onlyKeys = (o: Body, keys: string[]) => Object.keys(o).every((k) => keys.includes(k))
const versionOf = (v: unknown) => (typeof v === 'number' && Number.isInteger(v) && v > 0 ? v : null)

// ---------- places (Settings "Subdivisions and areas") ----------

type PlaceWrite = Omit<PlaceInput, 'phases'>

/** The city must be shown in forms (or be the place's own city when editing); the barangay must be in it. */
function cityBarangayFail(cities: CityJSON[], p: PlaceWrite, ownCity: number | null): Fail | null {
  const city = cities.find((c) => c.id === p.cityId)
  if (!city || (!city.inForms && city.id !== ownCity)) return { error: 'validation', field: 'city', message: SETTINGS_COPY.city }
  if (p.barangayId !== null && !city.barangays.some((b) => b.id === p.barangayId))
    return { error: 'validation', field: 'barangay', message: SETTINGS_COPY.barangay }
  return null
}

const placeFound = async (ctx: Ctx, req: Req, id: number, dealsUsing: number) => {
  const { locations } = await loadSettings(ctx, [], req)
  const location = locations.find((l) => l.id === id)!
  return { location: { ...location, dealCount: dealsUsing } }
}

/** POST /api/places (v2 part 03 §11). */
export async function createLocation(ctx: Ctx, body: Body): Promise<{ location: LocationJSON } | Fail> {
  const name = str(body.name)
  const center = str(body.center)
  const kind = body.kind ?? 'Subdivision'
  const cityId = idOf(body.cityId)
  const barangayId = idOf(body.barangayId)
  const phases = strList(body.phases)
  if (name === null || center === null || cityId === BAD || barangayId === BAD || phases === null) return bad
  if (!KINDS.includes(kind as Kind)) return { error: 'validation', field: 'kind', message: 'Choose the kind of place.' }
  return inTx(ctx.payload, async (req) => {
    const { locations, cities } = await loadSettings(ctx, [], req)
    const input: PlaceInput = {
      name: name ?? '',
      center: center ?? '',
      kind: kind as Kind,
      cityId: cityId ?? null,
      barangayId: kind === 'Zone' ? null : (barangayId ?? null),
      phases,
    }
    const fail = checkPlace(input, locations)
    if (fail) return { error: 'validation', ...fail }
    const cbFail = cityBarangayFail(cities, input, null)
    if (cbFail) return cbFail
    const p = parsePin(input.center)!
    const clean = cleanName(input.name)
    try {
      const doc = await ctx.payload.create({
        collection: 'comps-locations',
        data: {
          name: clean,
          kind: input.kind,
          city: input.cityId!,
          barangay: input.barangayId,
          lat: round6(p.lat),
          lng: round6(p.lng),
          hidden: false,
          sortOrder: nextSort(locations),
          version: 1,
        },
        ...as(ctx, req),
      })
      for (const [i, phase] of splitPhases(phases.join('\n')).entries())
        await ctx.payload.create({ collection: 'comps-phases', data: { place: doc.id, name: phase, sortOrder: i + 1 }, ...as(ctx, req) })
      return placeFound(ctx, req, doc.id, 0)
    } catch (e) {
      if (isUniqueViolation(e)) return { error: 'validation', field: 'name', message: SETTINGS_COPY.taken(clean) }
      throw e
    }
  })
}

/**
 * PATCH /api/places/{id} (v2 part 03 §11): `{ version, changes, phases: { add, rename, remove } }`.
 * A rename changes one row: every deal shows the new name at once. Removed phases keep their
 * listings and deals (part 02 §3).
 */
export async function updateLocation(ctx: Ctx, id: number, body: Body): Promise<{ location: LocationJSON; dealsUsing: number; listingsUsing: number } | Fail> {
  const version = versionOf(body.version)
  const changes = body.changes === undefined ? {} : obj(body.changes)
  const ph = body.phases === undefined ? {} : obj(body.phases)
  if (version === null || !changes || !ph) return bad
  if (!onlyKeys(changes, ['name', 'kind', 'cityId', 'barangayId', 'center', 'hidden']) || !onlyKeys(ph, ['add', 'rename', 'remove'])) return bad
  if (changes.hidden !== undefined && typeof changes.hidden !== 'boolean') return bad
  if (str(changes.name) === null || str(changes.center) === null) return bad
  const cityId = idOf(changes.cityId)
  const barangayId = idOf(changes.barangayId)
  const add = strList(ph.add)
  const rename = ph.rename === undefined ? [] : Array.isArray(ph.rename) ? (ph.rename as unknown[]) : null
  const remove = ph.remove === undefined ? [] : Array.isArray(ph.remove) ? (ph.remove as unknown[]) : null
  if (cityId === BAD || cityId === null || barangayId === BAD || !add || !rename || !remove) return bad
  const renames = rename.map((r) => ({ id: idOf(obj(r)?.id), name: str(obj(r)?.name) }))
  if (renames.some((r) => typeof r.id !== 'number' || typeof r.name !== 'string') || remove.some((x) => typeof idOf(x) !== 'number')) return bad
  if (changes.kind !== undefined && !KINDS.includes(changes.kind as Kind)) return { error: 'validation', field: 'kind', message: 'Choose the kind of place.' }

  return inTx(ctx.payload, async (req) => {
    const saved = await lockVersion(ctx.payload, req, 'comps_locations', id)
    if (saved === null) return { error: 'not_found' }
    if (saved !== version) return conflict
    const { locations, cities } = await loadSettings(ctx, [], req)
    const cur = locations.find((l) => l.id === id)!
    const kind = (changes.kind as Kind | undefined) ?? cur.kind
    const input: PlaceInput = {
      name: changes.name === undefined ? cur.name : String(changes.name),
      center: changes.center === undefined ? `${cur.lat}, ${cur.lng}` : String(changes.center),
      kind,
      cityId: cityId ?? cur.cityId,
      barangayId: kind === 'Zone' ? null : barangayId !== undefined ? barangayId : cur.barangayId,
      phases: [...add, ...renames.map((r) => r.name as string)],
    }
    // Hide and Show (the row menu) change nothing else, so the dialog's checks do not apply: a
    // Subdivision saved before barangays existed ("Not set", P23) can still be hidden.
    const onlyHidden = Object.keys(changes).every((k) => k === 'hidden') && !add.length && !renames.length && !remove.length
    if (!onlyHidden) {
      const fail = checkPlace(input, locations, id)
      if (fail) return { error: 'validation', ...fail }
      const cbFail = cityBarangayFail(cities, input, cur.cityId)
      if (cbFail) return cbFail
    }
    if (changes.hidden === true && !cur.hidden && locations.filter((l) => !l.hidden).length <= 1) return { error: 'conflict', message: SETTINGS_COPY.lastShownPlace }
    const p = parsePin(input.center)!
    const name = cleanName(input.name)
    const dealsUsing = await dealCount(ctx, req, 'location', id)
    try {
      await ctx.payload.update({
        collection: 'comps-locations',
        id,
        data: {
          name,
          kind,
          city: input.cityId!,
          barangay: input.barangayId,
          lat: round6(p.lat),
          lng: round6(p.lng),
          ...(changes.hidden !== undefined ? { hidden: changes.hidden as boolean } : {}),
        },
        ...as(ctx, req),
      })
    } catch (e) {
      if (isUniqueViolation(e)) return { error: 'validation', field: 'name', message: SETTINGS_COPY.taken(name) }
      throw e
    }

    // Phases: removes, then renames, then adds (so a removed name can come back).
    const live = cur.phases.filter((x) => !x.removed)
    const removeIds = new Set(remove.map((x) => idOf(x) as number).filter((x) => live.some((l) => l.id === x)))
    const now = new Date().toISOString()
    for (const pid of removeIds) await ctx.payload.update({ collection: 'comps-phases', id: pid, data: { removedAt: now }, ...as(ctx, req) })
    const names = new Map(live.filter((l) => !removeIds.has(l.id)).map((l) => [l.id, l.name]))
    for (const r of renames) {
      const pid = r.id as number
      const next = cleanName(r.name)
      if (!names.has(pid) || !next || next === names.get(pid)) continue
      const clash = [...names].find(([other, n]) => other !== pid && n.toLowerCase() === next.toLowerCase())
      if (clash) return { error: 'validation', field: 'phases', message: SETTINGS_COPY.taken(clash[1]) }
      await ctx.payload.update({ collection: 'comps-phases', id: pid, data: { name: next }, ...as(ctx, req) })
      names.set(pid, next)
    }
    const taken = new Set([...names.values()].map((n) => n.toLowerCase()))
    let sort = cur.phases.length
    for (const phase of splitPhases(add.join('\n'))) {
      if (taken.has(phase.toLowerCase())) continue
      taken.add(phase.toLowerCase())
      await ctx.payload.create({ collection: 'comps-phases', data: { place: id, name: phase, sortOrder: ++sort }, ...as(ctx, req) })
    }
    return { ...(await placeFound(ctx, req, id, dealsUsing)), dealsUsing, listingsUsing: 0 }
  })
}

/** DELETE /api/places/{id}: refused while a live deal uses it, or when it is the last (shown) one. */
export async function deleteLocation(ctx: Ctx, id: number): Promise<{ ok: true } | Fail> {
  return inTx(ctx.payload, async (req) => {
    const { locations } = await loadSettings(ctx, [], req)
    const cur = locations.find((l) => l.id === id)
    if (!cur) return { error: 'not_found' }
    const n = (await dealCount(ctx, req, 'location', id)) + (await listingCount(ctx, req, 'place', id))
    if (n) return { error: 'conflict', message: SETTINGS_COPY.usedBy(n) }
    if (locations.length <= 1) return { error: 'conflict', message: SETTINGS_COPY.lastPlace }
    if (!locations.some((l) => l.id !== id && !l.hidden)) return { error: 'conflict', message: SETTINGS_COPY.noneShownLeft }
    // Deleted (trashed) deals do not count as "used", but still point here: they keep the name
    // as a legacy name, so Undo within the purge window still brings them back.
    await ctx.payload.update({
      collection: 'comps-deals',
      where: { and: [{ location: { equals: id } }, { deletedAt: { exists: true } }] },
      data: { location: null, legacyLocationName: cur.name },
      trash: true,
      context: { keepStamps: true },
      ...as(ctx, req),
    })
    // Its phases go with it (the foreign key cascades too).
    await ctx.payload.delete({ collection: 'comps-phases', where: { place: { equals: id } }, ...as(ctx, req) })
    await ctx.payload.delete({ collection: 'comps-locations', id, ...as(ctx, req) })
    return { ok: true as const }
  })
}

// ---------- property types ----------

const iconOf = (v: unknown): TypeIcon | null | undefined | typeof BAD =>
  v === undefined ? undefined : v === null ? null : ICON_KEYS.includes(v as TypeIcon) ? (v as TypeIcon) : BAD

/** POST /api/types. `icon` null follows the category and form (saved only when picked by hand). */
export async function createType(ctx: Ctx, body: Body): Promise<{ type: TypeJSON } | Fail> {
  const name = str(body.name)
  const icon = iconOf(body.icon)
  if (name === null || icon === BAD) return bad
  const category = body.category ?? 'Residential'
  const form = body.form ?? 'lot'
  return inTx(ctx.payload, async (req) => {
    const { types } = await loadSettings(ctx, [], req)
    const fail = checkType({ name: name ?? '' }, types)
    if (fail) return { error: 'validation', ...fail }
    if (!CATEGORIES.includes(category as Category)) return { error: 'validation', field: 'category', message: 'Choose one of the four categories.' }
    if (!FORMS.includes(form as Form)) return { error: 'validation', field: 'form', message: 'Choose how it is priced.' }
    const clean = cleanName(name)
    try {
      const doc = await ctx.payload.create({
        collection: 'comps-property-types',
        data: { name: clean, category: category as Category, form: form as Form, icon: icon ?? null, hidden: false, sortOrder: nextSort(types), version: 1 },
        ...as(ctx, req),
      })
      return { type: typeJSON(doc, 0) }
    } catch (e) {
      if (isUniqueViolation(e)) return { error: 'validation', field: 'name', message: SETTINGS_COPY.taken(clean) }
      throw e
    }
  })
}

/** PATCH /api/types/{id}: `{ version, changes: { name, category, form, icon, hidden } }`. */
export async function updateType(ctx: Ctx, id: number, body: Body): Promise<{ type: TypeJSON; dealsUsing: number; listingsUsing: number } | Fail> {
  const version = versionOf(body.version)
  const changes = body.changes === undefined ? {} : obj(body.changes)
  if (version === null || !changes || !onlyKeys(changes, ['name', 'category', 'form', 'icon', 'hidden'])) return bad
  if (changes.hidden !== undefined && typeof changes.hidden !== 'boolean') return bad
  const icon = iconOf(changes.icon)
  if (str(changes.name) === null || icon === BAD) return bad
  return inTx(ctx.payload, async (req) => {
    const saved = await lockVersion(ctx.payload, req, 'comps_property_types', id)
    if (saved === null) return { error: 'not_found' }
    if (saved !== version) return conflict
    const { types } = await loadSettings(ctx, [], req)
    const cur = types.find((t) => t.id === id)!
    const name = changes.name === undefined ? cur.name : cleanName(changes.name)
    const fail = checkType({ name }, types, id)
    if (fail) return { error: 'validation', ...fail }
    if (changes.category !== undefined && !CATEGORIES.includes(changes.category as Category))
      return { error: 'validation', field: 'category', message: 'Choose one of the four categories.' }
    if (changes.form !== undefined && !FORMS.includes(changes.form as Form)) return { error: 'validation', field: 'form', message: 'Choose how it is priced.' }
    const dealsUsing = await dealCount(ctx, req, 'propertyType', id)
    if (changes.form !== undefined && changes.form !== cur.form && dealsUsing) return { error: 'conflict', message: SETTINGS_COPY.formLocked }
    if (changes.hidden === true && !cur.hidden && types.filter((t) => !t.hidden).length <= 1) return { error: 'conflict', message: SETTINGS_COPY.lastShownType }
    try {
      const doc = await ctx.payload.update({
        collection: 'comps-property-types',
        id,
        data: {
          name,
          ...(changes.category !== undefined ? { category: changes.category as Category } : {}),
          ...(changes.form !== undefined ? { form: changes.form as Form } : {}),
          ...(icon !== undefined ? { icon } : {}),
          ...(changes.hidden !== undefined ? { hidden: changes.hidden as boolean } : {}),
        },
        ...as(ctx, req),
      })
      return { type: typeJSON(doc, dealsUsing), dealsUsing, listingsUsing: 0 }
    } catch (e) {
      if (isUniqueViolation(e)) return { error: 'validation', field: 'name', message: SETTINGS_COPY.taken(name) }
      throw e
    }
  })
}

export async function deleteType(ctx: Ctx, id: number): Promise<{ ok: true } | Fail> {
  return inTx(ctx.payload, async (req) => {
    const { types } = await loadSettings(ctx, [], req)
    const cur = types.find((t) => t.id === id)
    if (!cur) return { error: 'not_found' }
    const n = (await dealCount(ctx, req, 'propertyType', id)) + (await listingCount(ctx, req, 'propertyType', id))
    if (n) return { error: 'conflict', message: SETTINGS_COPY.usedBy(n) }
    if (types.length <= 1) return { error: 'conflict', message: SETTINGS_COPY.lastType }
    if (!types.some((t) => t.id !== id && !t.hidden)) return { error: 'conflict', message: SETTINGS_COPY.noneShownLeft }
    await ctx.payload.update({
      collection: 'comps-deals',
      where: { and: [{ propertyType: { equals: id } }, { deletedAt: { exists: true } }] },
      data: { propertyType: null, legacyTypeName: cur.name },
      trash: true,
      context: { keepStamps: true },
      ...as(ctx, req),
    })
    await ctx.payload.delete({ collection: 'comps-property-types', id, ...as(ctx, req) })
    return { ok: true as const }
  })
}

// ---------- cities ----------

/** GET /api/cities?all=1: every PSGC city and municipality (for "Add a city"), by name. */
export async function listAllCities(ctx: Ctx): Promise<{ cities: CityListJSON[] }> {
  const res = await ctx.payload.find({
    collection: 'comps-cities',
    depth: 0,
    pagination: false,
    sort: 'name',
    select: { name: true, province: true, region: true, inForms: true, usedForComps: true, version: true },
    where: { retired: { equals: false } },
    ...as(ctx),
  })
  return {
    cities: res.docs.map((c) => ({ id: c.id, name: c.name, province: c.province ?? null, region: c.region, inForms: !!c.inForms, usedForComps: !!c.usedForComps, version: Number(c.version) })),
  }
}

/**
 * PATCH /api/cities/{id}: `{ version, changes: { inForms } | { usedForComps } }` (v2 part 06f §7).
 * Comps on also turns In forms on; In forms off also turns comps off (the database holds "comps
 * implies in forms"). The last comps city cannot go off. `soldToAdd` counts sold listings to
 * offer for the comps; it stays zero until Listings exist (SET-013).
 */
export async function updateCity(ctx: Ctx, id: number, body: Body): Promise<{ city: CityJSON; soldToAdd: { ready: number; missing: number } } | Fail> {
  const version = versionOf(body.version)
  const changes = obj(body.changes)
  if (version === null || !changes || Object.keys(changes).length !== 1 || !onlyKeys(changes, ['inForms', 'usedForComps'])) return bad
  const [[key, value]] = Object.entries(changes) as [['inForms' | 'usedForComps', unknown]]
  if (typeof value !== 'boolean') return bad
  return inTx(ctx.payload, async (req) => {
    const saved = await lockVersion(ctx.payload, req, 'comps_cities', id)
    if (saved === null) return { error: 'not_found' }
    if (saved !== version) return conflict
    const cur = await ctx.payload.findByID({ collection: 'comps-cities', id, depth: 0, ...as(ctx, req) })
    const data = key === 'usedForComps' ? (value ? { usedForComps: true, inForms: true } : { usedForComps: false }) : value ? { inForms: true } : { inForms: false, usedForComps: false }
    if (cur.usedForComps && data.usedForComps === false) {
      const others = await ctx.payload.count({ collection: 'comps-cities', where: { and: [{ usedForComps: { equals: true } }, { id: { not_equals: id } }] }, ...as(ctx, req) })
      if (!others.totalDocs) return { error: 'conflict', message: SETTINGS_COPY.lastComps }
    }
    await ctx.payload.update({ collection: 'comps-cities', id, data, ...as(ctx, req) })
    const { cities } = await loadSettings(ctx, [], req)
    const city = cities.find((c) => c.id === id) ?? cityJSON({ ...cur, ...data, version: saved + 1 }, [])
    return { city, soldToAdd: { ready: 0, missing: 0 } }
  })
}

// ---------- default lists (v2 part 02 §8) ----------

/**
 * Inserts the default Settings lists when they are empty, stamped as the admin. Runs from
 * seed:admin (every environment, production included), seed:sample and staging:reset. Safe to
 * repeat: lists that already have rows are left alone, so edits made in the app are never
 * overwritten. Cities come from PSGC: when a default city is missing, the committed sample is
 * loaded (production runs the full `psgc:import` too). The default switches are set only on a
 * fresh environment (no places yet).
 */
export async function ensureDefaultSettings(payload: Payload, admin: User): Promise<{ locations: number; types: number }> {
  const opts = { user: admin, overrideAccess: true as const }
  const added = { locations: 0, types: 0 }
  const codes = DEFAULT_CITIES.map((c) => c.psgc)
  const have = await payload.find({ collection: 'comps-cities', where: { psgcCode: { in: codes } }, depth: 0, pagination: false, ...opts })
  if (have.docs.length < codes.length) await importPsgc(payload, readPsgcDir(SAMPLE_DIR))
  if ((await payload.count({ collection: 'comps-locations', ...opts })).totalDocs === 0) {
    const cityId = new Map<string, number>()
    for (const [i, c] of DEFAULT_CITIES.entries()) {
      const row = (await payload.find({ collection: 'comps-cities', where: { psgcCode: { equals: c.psgc } }, depth: 0, limit: 1, ...opts })).docs[0]
      await payload.update({ collection: 'comps-cities', id: row.id, data: { inForms: c.inForms, usedForComps: c.usedForComps, sortOrder: i + 1 }, ...opts })
      cityId.set(c.psgc, row.id)
    }
    for (const [i, l] of DEFAULT_LOCATIONS.entries()) {
      const city = cityId.get(l.city)!
      let barangay: number | null = null
      if (l.barangay) {
        const brgys = await payload.find({ collection: 'comps-barangays', where: { city: { equals: city } }, depth: 0, pagination: false, ...opts })
        barangay = brgys.docs.find((b) => looseName(b.name) === looseName(l.barangay!))?.id ?? null
      }
      const doc = await payload.create({
        collection: 'comps-locations',
        data: { name: l.name, kind: l.kind, city, barangay, lat: l.lat, lng: l.lng, hidden: false, sortOrder: i + 1, version: 1 },
        ...opts,
      })
      for (const [j, phase] of l.phases.entries())
        await payload.create({ collection: 'comps-phases', data: { place: doc.id, name: phase, sortOrder: j + 1 }, ...opts })
      added.locations++
    }
  }
  if ((await payload.count({ collection: 'comps-property-types', ...opts })).totalDocs === 0) {
    for (const [i, t] of DEFAULT_TYPES.entries()) {
      await payload.create({ collection: 'comps-property-types', data: { ...t, hidden: false, sortOrder: i + 1, version: 1 }, ...opts })
      added.types++
    }
  }
  return added
}


// ---------- deals (§14.3) ----------

type DealOut = { deal: DealJSON }

const blankish = (v: unknown) => v === undefined || v === null || String(v).trim() === ''

/**
 * Resolves the place and type a deal input names. An id must exist (hidden ones are accepted,
 * §14.3); a legacy name is only accepted when editing a deal that already has that name.
 */
async function resolveRefs(ctx: Ctx, req: Req, body: DealInput, current: CompsDeal | null) {
  const { locations, types } = await loadSettings(ctx, [], req)
  const locId = blankish(body.locationId) ? null : Number(body.locationId)
  const typeId = blankish(body.typeId) ? null : Number(body.typeId)
  const loc = locId === null ? null : (locations.find((l) => l.id === locId) ?? null)
  const type = typeId === null ? null : (types.find((t) => t.id === typeId) ?? null)
  const legacyLoc =
    !loc && !blankish(body.legacyLocationName) && current?.legacyLocationName && body.legacyLocationName === current.legacyLocationName
      ? current.legacyLocationName
      : null
  const legacyType =
    !type && !blankish(body.legacyTypeName) && current?.legacyTypeName && body.legacyTypeName === current.legacyTypeName ? current.legacyTypeName : null
  return { locations, types, loc, type, legacyLoc, legacyType }
}

/** Runs §8.6.3 and builds §8.6.4 for a create (current = null) or a replace. */
async function prepareDeal(ctx: Ctx, req: Req, body: DealInput, current: CompsDeal | null) {
  const r = await resolveRefs(ctx, req, body, current)
  if (!r.type && !r.legacyType) return { fail: bad }
  const typeInfo: TypeInfo = r.type ? { form: r.type.form, category: r.type.category } : LEGACY_TYPE
  const locName = r.loc?.name ?? r.legacyLoc
  const locKey = r.loc ? refKey({ id: r.loc.id, name: r.loc.name }) : r.legacyLoc ? refKey({ id: null, name: r.legacyLoc }) : ''
  let others: DupCandidate[] = []
  if (locName && !blankish(body.details)) {
    const where: Where = r.loc ? { location: { equals: r.loc.id } } : { legacyLocationName: { equals: r.legacyLoc } }
    const found = await ctx.payload.find({ collection: 'comps-deals', where, depth: 0, pagination: false, ...as(ctx, req) })
    others = found.docs.map((d) => ({ id: d.id, locKey, details: d.details ?? null, price: Number(d.price) }))
  }
  const err = checkDeal(body, {
    kind: r.loc ? r.loc.kind : r.legacyLoc ? '' : null,
    type: typeInfo,
    locKey,
    others,
    editId: current?.id ?? null,
    today: manilaISO(),
  })
  if (err) return { fail: { error: 'validation', ...err } as Fail }
  const data = {
    ...buildRecord(body, typeInfo),
    location: r.loc?.id ?? null,
    legacyLocationName: r.loc ? null : r.legacyLoc,
    propertyType: r.type?.id ?? null,
    legacyTypeName: r.type ? null : r.legacyType,
  }
  const L = new Map(r.locations.map((l) => [l.id, l]))
  const T = new Map(r.types.map((t) => [t.id, t]))
  return { data, L, T }
}

/** GET /api/deals: live deals, newest first. */
export async function listDeals(ctx: Ctx): Promise<{ deals: DealJSON[] }> {
  return { deals: (await loadBootstrap(ctx)).deals }
}

/** POST /api/deals. */
export async function createDeal(ctx: Ctx, body: DealInput): Promise<DealOut | Fail> {
  if (!inputShapeOk(body)) return bad
  return inTx(ctx.payload, async (req) => {
    const p = await prepareDeal(ctx, req, body, null)
    if ('fail' in p) return p.fail!
    const doc = await ctx.payload.create({ collection: 'comps-deals', data: { ...p.data, version: 1 }, depth: 0, ...as(ctx, req) })
    return { deal: serializeDeal(doc, p.L, p.T) }
  })
}

/** A saved deal as deal input, so a PATCH can lay only the changed fields over it. */
export function dealToInput(d: CompsDeal): DealInput {
  return {
    locationId: relId(d.location),
    legacyLocationName: d.legacyLocationName ?? null,
    typeId: relId(d.propertyType),
    legacyTypeName: d.legacyTypeName ?? null,
    pin: `${Number(d.lat)}, ${Number(d.lng)}`,
    details: d.details ?? null,
    area: d.area,
    lotArea: d.lotArea ?? null,
    frontage: d.frontage ?? null,
    price: d.price,
    date: d.dateSold,
    codeOrLink: d.code || d.link || null,
    note: d.note ?? null,
    corner: !!d.corner,
    ridgeView: d.view === 'Ridge view',
    terrain: d.terrain ?? null,
    cond: d.cond ?? null,
    year: d.yearBuilt ?? null,
    floor: d.floor ?? null,
    furn: d.furn ?? null,
    beds: d.beds ?? null,
    baths: d.baths ?? null,
    parking: d.parking ?? null,
    parkIncl: d.parkIncl ?? null,
    storeys: d.storeys ?? null,
    fin: d.fin ?? null,
    asking: d.asking ?? null,
    dom: d.dom ?? null,
  }
}

export const DEAL_PATCH_KEYS = ['version', 'changes', 'overwrite'] as const

/**
 * PATCH /api/deals/{id} (v2 part 03 §7, §9): `{ version, changes, overwrite? }`. The changed
 * fields are laid over the saved deal and the whole result runs the same checks as a new deal.
 * The row is locked and its version compared inside the transaction: an older version answers
 * 409 `version_conflict` with the deal as saved now, unless `overwrite` is true ("Save anyway").
 * Keeps createdAt/createdBy (ADD-012).
 */
export async function updateDeal(ctx: Ctx, id: number, body: Body): Promise<DealOut | Fail> {
  const version = versionOf(body.version)
  const changes = obj(body.changes)
  if (!version || !changes || !onlyKeys(changes, [...DEAL_INPUT_KEYS]) || (body.overwrite !== undefined && typeof body.overwrite !== 'boolean')) return bad
  if (!inputShapeOk(changes)) return bad
  return inTx(ctx.payload, async (req) => {
    const saved = await lockVersion(ctx.payload, req, 'comps_deals', id)
    const current = saved === null ? null : await findLive(ctx, req, id)
    if (!current) return { error: 'not_found' }
    if (saved !== version && body.overwrite !== true) {
      const { locations, types } = await loadSettings(ctx, [], req)
      return { error: 'version_conflict', current: serializeDeal(current, new Map(locations.map((l) => [l.id, l])), new Map(types.map((t) => [t.id, t]))) }
    }
    const input: DealInput = { ...dealToInput(current), ...(changes as DealInput) }
    const p = await prepareDeal(ctx, req, input, current)
    if ('fail' in p) return p.fail!
    const doc = await ctx.payload.update({ collection: 'comps-deals', id, data: p.data, depth: 0, ...as(ctx, req) })
    return { deal: serializeDeal(doc, p.L, p.T) }
  })
}

async function findLive(ctx: Ctx, req: Req, id: number): Promise<CompsDeal | null> {
  const res = await ctx.payload.find({ collection: 'comps-deals', where: { id: { equals: id } }, depth: 0, limit: 1, ...as(ctx, req) })
  return res.docs[0] ?? null
}

/** DELETE /api/deals/{id}: soft delete (Payload trash; the hook stamps deletedBy). */
export async function trashDeal(ctx: Ctx, id: number): Promise<{ id: number; listing: null } | Fail> {
  return inTx(ctx.payload, async (req) => {
    if (!(await findLive(ctx, req, id))) return { error: 'not_found' }
    await ctx.payload.update({ collection: 'comps-deals', id, data: { deletedAt: new Date().toISOString(), deletedReason: 'deleted' }, depth: 0, ...as(ctx, req) })
    // `listing`: the listing the deal came from (v2 part 03 §7); deals get listings in L1.
    return { id, listing: null }
  })
}

/** POST /api/deals/{id}/restore: Undo. Clears deletedAt/deletedBy; the edit stamps stay as they were (DATA-003). */
export async function restoreDeal(ctx: Ctx, id: number): Promise<(DealOut & { listing: null }) | Fail> {
  return inTx(ctx.payload, async (req) => {
    const res = await ctx.payload.find({ collection: 'comps-deals', where: { id: { equals: id } }, trash: true, depth: 0, limit: 1, ...as(ctx, req) })
    const cur = res.docs[0]
    if (!cur) return { error: 'not_found' }
    const doc = cur.deletedAt
      ? await ctx.payload.update({ collection: 'comps-deals', id, data: { deletedAt: null, deletedReason: null }, trash: true, depth: 0, ...as(ctx, req) })
      : cur
    const { locations, types } = await loadSettings(ctx, [], req)
    return { deal: serializeDeal(doc, new Map(locations.map((l) => [l.id, l])), new Map(types.map((t) => [t.id, t]))), listing: null }
  })
}
