/**
 * Listings on the Payload Local API (v2 PRD part 03 §5, §6 publish, §9, §12): the ListingSummary
 * shape, read, add, edit, publish, delete and restore, with History, market periods, the
 * same-property warning and version conflicts. Status actions are in `data-actions.ts`; files in
 * `data-files.ts` (claimed here by a save). Not `server-only`, so scripts and db tests can call it.
 */
import type { CompsListing, CompsLocation, CompsPropertyType } from '@zeta/cms-config/types'

import { applyDocuments, applyPhotos, documentsOf, documentsShapeOk, fileHistory, photosOf, photosShapeOk, type DocumentsInput, type PhotosInput } from './data-files'
import { as, inTx, isFail, loadBootstrap, lockVersion, relId, txSql, type BootstrapJSON, type Ctx, type Fail, type Req } from './data'
import { isISODate } from './calendar'
import { COND_OPTS, FURN_OPTS, buildRecord, hasFurnish, hasParking, hasRooms, propertyKey, type TypeInfo } from './deals'
import { fmtDate, manilaISO, peso } from './format'
import {
  COUNTRIES,
  PLATFORMS,
  checkListing,
  dealFromListing,
  daysOnMarket,
  fixUrl,
  listingDuplicates,
  listingSearchText,
  phoneInput,
  phoneRead,
  phoneSaved,
  socParse,
  type Country,
  type ListingForDeal,
  type ListingInput,
  type Mode,
  type Platform,
  type Status,
  type WebMove,
} from './listings'
import { parsePin, pinOk, round6 } from './settings'
import { presignPhoto, storageConfigured } from './storage'

// ---------- the ListingSummary shape (part 03 §3) ----------

export type PeriodJSON = { startedOn: string; endedOn: string | null; endReason: 'sold' | 'leased' | 'off_market' | null }
export type DocSlots = { agreement: number; title: number; taxdec: number; plan: number; other: number }
export type ListingJSON = ReturnType<typeof serializeListing>
export type HistoryJSON = { id: number; enteredOn: string; kind: string; text: string }

const num = (v: number | null | undefined) => (v === null || v === undefined ? null : Number(v))

export type ListingExtras = { periods: PeriodJSON[]; liveDealId: number | null; photoCount: number; documentSlots: DocSlots; cover: { id: number; key: string; position: number } | null }
const NO_EXTRAS: ListingExtras = { periods: [], liveDealId: null, photoCount: 0, documentSlots: { agreement: 0, title: 0, taxdec: 0, plan: 0, other: 0 }, cover: null }

export function serializeListing(l: CompsListing, x: ListingExtras = NO_EXTRAS) {
  return {
    id: l.id,
    version: Number(l.version),
    code: l.code ?? '',
    mode: l.mode as Mode,
    status: l.status as Status,
    placeId: relId(l.place)!,
    barangayId: relId(l.barangay),
    phaseId: relId(l.phase),
    typeId: relId(l.propertyType)!,
    propertyDetails: l.propertyDetails ?? null,
    propertyKey: l.propertyKey ?? null,
    lat: num(l.lat),
    lng: num(l.lng),
    webExact: !!l.webExact,
    imported: !!l.imported,
    area: num(l.area),
    lotArea: num(l.lotArea),
    frontage: num(l.frontage),
    corner: !!l.corner,
    ridgeView: !!l.ridgeView,
    terrain: l.terrain ?? null,
    beds: num(l.beds),
    baths: num(l.baths),
    parking: num(l.parking),
    parkingIncluded: l.parkingIncluded ?? null,
    storeys: num(l.storeys),
    floorLevel: num(l.floorLevel),
    condition: l.condition ?? null,
    yearBuilt: num(l.yearBuilt),
    furnishing: l.furnishing ?? null,
    title: l.title ?? null,
    description: l.description ?? null,
    videoUrl: l.videoUrl ?? null,
    tourUrl: l.tourUrl ?? null,
    price: num(l.price),
    priceHidden: !!l.priceHidden,
    prevPrice: num(l.prevPrice),
    priceChangedOn: l.priceChangedOn ?? null,
    dateListed: l.dateListed ?? null,
    dateListedByHand: !!l.dateListedByHand,
    createdOn: l.createdOn ?? '',
    reservedOn: l.reservedOn ?? null,
    closedPrice: num(l.closedPrice),
    closedOn: l.closedOn ?? null,
    paymentMode: l.paymentMode ?? null,
    priceProof: l.priceProof ?? null,
    offReason: l.offReason ?? null,
    offOn: l.offOn ?? null,
    offNote: l.offNote ?? null,
    marketPeriods: x.periods,
    liveDealId: x.liveDealId,
    compsDealRemoved: !!l.compsDealRemoved,
    agreementType: l.agreementType ?? null,
    agreementSignedOn: l.agreementSignedOn ?? null,
    agreementEndsOn: l.agreementEndsOn ?? null,
    commissionType: l.commissionType ?? null,
    commissionValue: num(l.commissionValue),
    sellerName: l.sellerName ?? null,
    sellerPhone: l.sellerPhone ?? null,
    sellerPhoneCountry: l.sellerPhoneCountry ?? null,
    sellerEmail: l.sellerEmail ?? null,
    sellerSocial: l.sellerSocialPlatform && (l.sellerSocialUrl || l.sellerSocialUser) ? { platform: l.sellerSocialPlatform as Platform, url: l.sellerSocialUrl ?? '', user: l.sellerSocialUser ?? '' } : null,
    teamNotes: l.teamNotes ?? null,
    photoCount: x.photoCount,
    // Signed by `withCovers` (async), 400 px, valid for up to 12 h.
    coverPhoto: null as { id: number; url: string } | null,
    documentSlots: x.documentSlots,
    createdAt: l.createdAt,
    createdBy: relId(l.createdBy),
    updatedAt: l.editedAt ?? l.updatedAt,
    updatedBy: relId(l.editedBy),
  }
}

/** The saved move of the website's circle (issue #120 A1). Only the feed and the team's own form read it; it is not in ListingJSON. */
export function webMoveOf(l: Pick<CompsListing, 'webMoveEast' | 'webMoveNorth'>): WebMove | null {
  const [east, north] = [num(l.webMoveEast), num(l.webMoveNorth)]
  return east === null || north === null ? null : [east, north]
}

/** The extras of many listings at once: periods, live deal, photo and document counts. */
export async function listingExtras(ctx: Ctx, ids: number[], req?: Req): Promise<Map<number, ListingExtras>> {
  const out = new Map<number, ListingExtras>()
  for (const id of ids) out.set(id, { periods: [], liveDealId: null, photoCount: 0, documentSlots: { agreement: 0, title: 0, taxdec: 0, plan: 0, other: 0 }, cover: null })
  if (!ids.length) return out
  const inIds = { in: ids }
  const [periods, deals, photos, docs] = await Promise.all([
    ctx.payload.find({ collection: 'comps-listing-periods', where: { listing: inIds }, sort: 'startedOn', depth: 0, pagination: false, ...as(ctx, req) }),
    ctx.payload.find({ collection: 'comps-deals', where: { listing: inIds }, depth: 0, pagination: false, select: { listing: true }, ...as(ctx, req) }),
    ctx.payload.find({ collection: 'comps-listing-photos', where: { listing: inIds }, depth: 0, pagination: false, select: { listing: true, position: true, variants: true }, ...as(ctx, req) }),
    ctx.payload.find({ collection: 'comps-listing-documents', where: { listing: inIds }, depth: 0, pagination: false, select: { listing: true, slot: true }, ...as(ctx, req) }),
  ])
  for (const p of periods.docs) out.get(relId(p.listing)!)?.periods.push({ startedOn: p.startedOn, endedOn: p.endedOn ?? null, endReason: (p.endReason as PeriodJSON['endReason']) ?? null })
  for (const d of deals.docs) {
    const e = out.get(relId(d.listing)!)
    if (e) e.liveDealId = d.id
  }
  for (const p of photos.docs) {
    const e = out.get(relId(p.listing)!)
    if (!e) continue
    e.photoCount++
    const key = (p.variants as Record<string, string> | null)?.['400']
    if (key && (!e.cover || Number(p.position) < e.cover.position)) e.cover = { id: p.id, key, position: Number(p.position) }
  }
  for (const d of docs.docs) {
    const e = out.get(relId(d.listing)!)
    if (e) e.documentSlots[d.slot as keyof DocSlots]++
  }
  return out
}

/** Signs each listing's cover link (400 px, up to 12 h; 03 §3). Presigning is local, no network call. */
async function withCovers(list: ListingJSON[], x: Map<number, ListingExtras>): Promise<ListingJSON[]> {
  if (!storageConfigured()) return list
  await Promise.all(
    list.map(async (l) => {
      const c = x.get(l.id)?.cover
      if (c) l.coverPhoto = { id: c.id, url: await presignPhoto(c.key) }
    }),
  )
  return list
}

/** Listing rows as the ListingSummary shape, with their extras and signed covers (bootstrap, sync). */
export async function summariesOf(ctx: Ctx, docs: CompsListing[], req?: Req): Promise<ListingJSON[]> {
  const x = await listingExtras(ctx, docs.map((l) => l.id), req)
  return withCovers(docs.map((l) => serializeListing(l, x.get(l.id))), x)
}

/** Every live listing for the bootstrap (part 03 §3): date listed newest first, drafts by created day. */
export async function loadListings(ctx: Ctx, req?: Req): Promise<ListingJSON[]> {
  const res = await ctx.payload.find({ collection: 'comps-listings', depth: 0, pagination: false, ...as(ctx, req) })
  const x = await listingExtras(ctx, res.docs.map((l) => l.id), req)
  const day = (l: CompsListing) => l.dateListed ?? l.createdOn ?? ''
  const list = res.docs.sort((a, b) => (day(a) === day(b) ? b.id - a.id : day(a) < day(b) ? 1 : -1)).map((l) => serializeListing(l, x.get(l.id)))
  return withCovers(list, x)
}

export async function oneListing(ctx: Ctx, req: Req, id: number, trash = false): Promise<ListingJSON | null> {
  const res = await ctx.payload.find({ collection: 'comps-listings', where: { id: { equals: id } }, trash, depth: 0, limit: 1, ...as(ctx, req) })
  const l = res.docs[0]
  if (!l) return null
  const x = await listingExtras(ctx, [id], req)
  return (await withCovers([serializeListing(l, x.get(id))], x))[0]
}

export async function historyOf(ctx: Ctx, req: Req | undefined, id: number): Promise<HistoryJSON[]> {
  const res = await ctx.payload.find({ collection: 'comps-listing-history', where: { listing: { equals: id } }, sort: ['enteredOn', 'createdAt'], depth: 0, pagination: false, ...as(ctx, req) })
  return res.docs.map((h) => ({ id: h.id, enteredOn: h.enteredOn ?? '', kind: h.kind, text: h.text }))
}

/** GET /api/listings/{id} (part 03 §5): the listing, History oldest first, photos, documents, and the circle's move for the form's preview. */
export async function getListing(ctx: Ctx, id: number) {
  const listing = await oneListing(ctx, {}, id)
  if (!listing) return { error: 'not_found' } as Fail
  const [history, photos, documents, row] = await Promise.all([
    historyOf(ctx, undefined, id),
    photosOf(ctx, undefined, id),
    documentsOf(ctx, undefined, id),
    ctx.payload.find({ collection: 'comps-listings', where: { id: { equals: id } }, select: { webMoveEast: true, webMoveNorth: true }, depth: 0, limit: 1, ...as(ctx) }),
  ])
  return { listing, history, photos, documents, webMove: row.docs[0] ? webMoveOf(row.docs[0]) : null }
}

// ---------- listing input (part 03 §5) ----------

export const LISTING_INPUT_KEYS = [
  'mode', 'typeId', 'placeId', 'barangayId', 'phaseId', 'propertyDetails', 'pin', 'webExact', 'area', 'lotArea', 'frontage', 'corner', 'ridgeView', 'terrain',
  'beds', 'baths', 'parking', 'storeys', 'floorLevel', 'yearBuilt', 'parkingIncluded', 'condition', 'furnishing', 'title', 'description',
  'videoUrl', 'tourUrl', 'price', 'priceHidden', 'dateListed', 'agreementType', 'agreementSignedOn', 'agreementEndsOn', 'commissionType',
  'commissionValue', 'sellerName', 'sellerEmail', 'sellerPhoneCountry', 'sellerPhone', 'sellerSocialPlatform', 'sellerSocialInput', 'teamNotes',
] as const
export type ListingKey = (typeof LISTING_INPUT_KEYS)[number]
export type ListingBody = Partial<Record<ListingKey, unknown>>
/** Files in the listing input (03 §5): claimed uploads and removals, applied after the fields. */
export const FILE_INPUT_KEYS = ['photos', 'documents'] as const
type FileBody = { photos?: unknown; documents?: unknown }
const filesShapeOk = (b: FileBody) => (b.photos === undefined || photosShapeOk(b.photos)) && (b.documents === undefined || documentsShapeOk(b.documents))
export const LISTING_POST_KEYS = [...LISTING_INPUT_KEYS, ...FILE_INPUT_KEYS, 'publish', 'confirmDuplicate'] as const
export const LISTING_PATCH_KEYS = ['version', 'changes', 'overwrite', 'confirmDuplicate'] as const
export const ACTION_KEYS = ['version', 'confirmDuplicate'] as const

const isId = (v: unknown) => typeof v === 'number' && Number.isInteger(v) && v > 0
const isNumberish = (v: unknown) => v === null || (typeof v === 'number' && Number.isFinite(v)) || (typeof v === 'string' && v.length <= 40)
const isText = (max: number) => (v: unknown) => v === null || (typeof v === 'string' && v.length <= max)
const isOneOf = (xs: readonly string[]) => (v: unknown) => v === null || (typeof v === 'string' && xs.includes(v))
const isDay = (v: unknown) => v === null || (typeof v === 'string' && isISODate(v))

const SHAPE: Record<ListingKey, (v: unknown) => boolean> = {
  mode: (v) => v === 'Sale' || v === 'Rent',
  typeId: isId,
  placeId: (v) => v === null || isId(v),
  barangayId: (v) => v === null || isId(v),
  phaseId: (v) => v === null || isId(v),
  propertyDetails: isText(200),
  pin: isText(80),
  webExact: (v) => typeof v === 'boolean',
  area: isNumberish,
  lotArea: isNumberish,
  frontage: isNumberish,
  corner: (v) => typeof v === 'boolean',
  ridgeView: (v) => typeof v === 'boolean',
  terrain: isOneOf(['Flat', 'Sloped', 'Irregular']),
  beds: isNumberish,
  baths: isNumberish,
  parking: isNumberish,
  storeys: isNumberish,
  floorLevel: isNumberish,
  yearBuilt: isNumberish,
  parkingIncluded: isOneOf(['Included', 'Separate']),
  condition: isText(40),
  furnishing: isText(40),
  title: isText(80),
  description: isText(2000),
  videoUrl: isText(500),
  tourUrl: isText(500),
  price: isNumberish,
  priceHidden: (v) => typeof v === 'boolean',
  dateListed: isDay,
  agreementType: isOneOf(['Exclusive', 'Non-exclusive']),
  agreementSignedOn: isDay,
  agreementEndsOn: isDay,
  commissionType: isOneOf(['Rate', 'Fixed']),
  commissionValue: isNumberish,
  sellerName: isText(80),
  sellerEmail: isText(80),
  sellerPhoneCountry: (v) => COUNTRIES.some((c) => c.c === v),
  sellerPhone: isText(40),
  sellerSocialPlatform: (v) => PLATFORMS.includes(v as Platform),
  sellerSocialInput: isText(500),
  teamNotes: isText(300),
}

/** Every key the body sends has the right shape (part 03 §2: else 400). */
export const listingShapeOk = (b: ListingBody) => (Object.keys(b) as ListingKey[]).every((k) => SHAPE[k]?.(b[k]))

const s = (v: unknown) => (v === null || v === undefined ? '' : String(v))
const whole = (v: unknown): number | null => {
  const t = s(v).replace(/[₱,\s]/g, '').replace(/\.\d*$/, '')
  return /^\d+$/.test(t) && Number(t) > 0 ? Number(t) : null
}
const amount = (v: unknown): number | null => {
  const t = s(v).replace(/[₱,\s]/g, '')
  return t !== '' && Number.isFinite(Number(t)) && Number(t) > 0 ? Number(t) : null
}
const count = (v: unknown): number | null => {
  const t = s(v).trim()
  return /^\d+$/.test(t) ? Number(t) : null
}
const clean = (v: unknown) => (s(v).trim() ? s(v).replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').trim() : null)
const keepLines = (v: unknown) => (s(v).trim() ? s(v).trim() : null)

/** A saved listing as listing input, so a PATCH can lay the changed fields over it. */
export function listingToInput(l: ListingJSON): ListingBody {
  const phone = phoneRead(l.sellerPhone, (l.sellerPhoneCountry as Country | null) ?? null)
  return {
    mode: l.mode, typeId: l.typeId, placeId: l.placeId, barangayId: l.barangayId, phaseId: l.phaseId, propertyDetails: l.propertyDetails,
    pin: l.lat !== null && l.lng !== null ? `${l.lat}, ${l.lng}` : null, webExact: l.webExact, area: l.area, lotArea: l.lotArea, frontage: l.frontage,
    corner: l.corner, ridgeView: l.ridgeView, terrain: l.terrain, beds: l.beds, baths: l.baths, parking: l.parking, storeys: l.storeys,
    floorLevel: l.floorLevel, yearBuilt: l.yearBuilt, parkingIncluded: l.parkingIncluded, condition: l.condition, furnishing: l.furnishing,
    title: l.title, description: l.description, videoUrl: l.videoUrl, tourUrl: l.tourUrl, price: l.price, priceHidden: l.priceHidden,
    dateListed: l.dateListedByHand || l.status !== 'Draft' ? l.dateListed : null, agreementType: l.agreementType,
    agreementSignedOn: l.agreementSignedOn, agreementEndsOn: l.agreementEndsOn, commissionType: l.commissionType,
    commissionValue: l.commissionValue, sellerName: l.sellerName, sellerEmail: l.sellerEmail, sellerPhoneCountry: phone.country,
    sellerPhone: phone.digits || null, sellerSocialPlatform: l.sellerSocial?.platform ?? 'Facebook',
    sellerSocialInput: l.sellerSocial ? (l.sellerSocial.platform === 'Other' ? l.sellerSocial.url : l.sellerSocial.user) : null, teamNotes: l.teamNotes,
  }
}

type Refs = { place: CompsLocation; type: CompsPropertyType; info: TypeInfo }

/** The place and type a listing input points to; a hidden one only when the listing already has it. */
async function resolveRefs(ctx: Ctx, req: Req, b: ListingBody, current: ListingJSON | null): Promise<Refs | Fail | null> {
  if (!isId(b.typeId)) return { error: 'bad_request' }
  const type = (await ctx.payload.find({ collection: 'comps-property-types', where: { id: { equals: b.typeId } }, depth: 0, limit: 1, ...as(ctx, req) })).docs[0]
  if (!type || (type.hidden && current?.typeId !== type.id)) return { error: 'bad_request' }
  if (!isId(b.placeId)) return null
  const place = (await ctx.payload.find({ collection: 'comps-locations', where: { id: { equals: b.placeId } }, depth: 0, limit: 1, ...as(ctx, req) })).docs[0]
  if (!place || (place.hidden && current?.placeId !== place.id)) return null
  return { place, type, info: { form: type.form, category: type.category } }
}

const CONDS = COND_OPTS.map((o) => o[0])
const FURNS = FURN_OPTS.map((o) => o[0])

type Built = { data: Record<string, unknown>; check: ListingInput }

/**
 * The record a listing input saves (part 03 §5, 04 §8.1 rules first): fields that do not fit the
 * type are never saved; the pin parsed; money whole; the phone with its code; the social account
 * parsed; links with https:// added; the property key and the search text built here.
 */
async function buildListing(ctx: Ctx, req: Req, b: ListingBody, o: { soft: boolean; current: ListingJSON | null; byHand: boolean; saved?: ListingInput['saved']; status?: Status; imported?: boolean }): Promise<Built | Fail> {
  const refs = await resolveRefs(ctx, req, b, o.current)
  if (refs && isFail(refs)) return refs
  const mode = (b.mode as Mode) ?? 'Sale'
  const form = refs ? refs.info.form : 'lot'
  const kind = refs ? (refs.place.kind as 'Subdivision' | 'Zone') : null
  const platform = (b.sellerSocialPlatform as Platform) ?? 'Facebook'
  const country = (b.sellerPhoneCountry as Country) ?? 'PH'
  const check: ListingInput = {
    soft: o.soft, imported: o.imported ?? o.current?.imported ?? false, past: o.current?.status === 'Closed' || o.current?.status === 'Off',
    agreementType: (b.agreementType as string | null | undefined) ?? null, mode, form, pin: s(b.pin), placeId: refs ? refs.place.id : null, kind, barangayId: kind === 'Zone' ? ((b.barangayId as number | null) ?? null) : null,
    details: s(b.propertyDetails), area: s(b.area), lotArea: s(b.lotArea), frontage: s(b.frontage), price: s(b.price), dateListedByHand: o.byHand,
    dateListed: s(b.dateListed), title: s(b.title), yearBuilt: s(b.yearBuilt), floorLevel: s(b.floorLevel), agreementSignedOn: s(b.agreementSignedOn),
    agreementEndsOn: s(b.agreementEndsOn), commissionType: (b.commissionType as 'Rate' | 'Fixed' | null) ?? null, commissionValue: s(b.commissionValue),
    phoneCountry: country, phone: s(b.sellerPhone), email: s(b.sellerEmail), socialPlatform: platform, social: s(b.sellerSocialInput),
    videoUrl: s(b.videoUrl), tourUrl: s(b.tourUrl), today: manilaISO(), saved: o.saved,
  }
  const err = checkListing(check)
  if (err) return { error: 'validation', message: err.message, ...(err.field ? { field: err.field === 'details' ? 'propertyDetails' : err.field === 'phone' ? 'sellerPhone' : err.field === 'email' ? 'sellerEmail' : err.field === 'social' ? 'sellerSocialInput' : err.field === 'pin' ? 'pin' : err.field } : {}) }
  if (!refs) return { error: 'validation', message: 'Choose the subdivision or area.', field: 'placeId' }
  const { place, type, info } = refs
  // Rentals take a fixed commission only (Jong, 28 Nov 2026); the form never sends a rate.
  if (mode === 'Rent' && b.commissionType === 'Rate') return { error: 'bad_request' }
  // A barangay is the listing's own only for an Area, and must be in the place's city.
  let barangay: number | null = null
  if (kind === 'Zone' && b.barangayId) {
    const brgy = (await ctx.payload.find({ collection: 'comps-barangays', where: { id: { equals: b.barangayId } }, depth: 0, limit: 1, ...as(ctx, req) })).docs[0]
    if (!brgy || relId(brgy.city) !== relId(place.city)) return { error: 'bad_request' }
    barangay = brgy.id
  }
  let phase: { id: number; name: string } | null = null
  if (b.phaseId) {
    const ph = (await ctx.payload.find({ collection: 'comps-phases', where: { id: { equals: b.phaseId } }, depth: 0, limit: 1, ...as(ctx, req) })).docs[0]
    if (!ph || relId(ph.place) !== place.id || (ph.removedAt && o.current?.phaseId !== ph.id)) return { error: 'bad_request' }
    phase = { id: ph.id, name: ph.name }
  }
  const cond = clean(b.condition)
  if (cond && !CONDS.includes(cond) && cond !== o.current?.condition) return { error: 'bad_request' }
  const furn = clean(b.furnishing)
  if (furn && !FURNS.includes(furn) && furn !== o.current?.furnishing) return { error: 'bad_request' }

  const lot = info.form === 'lot'
  const house = info.form === 'house'
  const condo = info.form === 'condo'
  const rooms = hasRooms(info)
  const pin = s(b.pin).trim() ? parsePin(b.pin) : null
  const pinGood = pin && pinOk(pin) ? pin : null
  const parking = hasParking(info) ? count(b.parking) : null
  const phone = phoneInput(s(b.sellerPhone), country)
  const social = s(b.sellerSocialInput).trim() ? socParse(platform, s(b.sellerSocialInput)) : null
  const details = clean(b.propertyDetails)
  const cityId = relId(place.city)!
  const city = (await ctx.payload.find({ collection: 'comps-cities', where: { id: { equals: cityId } }, depth: 0, limit: 1, ...as(ctx, req) })).docs[0]
  const brgyName = async (id: number | null) =>
    id ? ((await ctx.payload.find({ collection: 'comps-barangays', where: { id: { equals: id } }, depth: 0, limit: 1, ...as(ctx, req) })).docs[0]?.name ?? null) : null
  const fixed = b.commissionType ?? null
  const data: Record<string, unknown> = {
    mode,
    place: place.id,
    barangay,
    phase: phase?.id ?? null,
    propertyType: type.id,
    propertyDetails: details,
    propertyKey: details ? propertyKey(details) || null : null,
    lat: pinGood ? round6(pinGood.lat) : null,
    lng: pinGood ? round6(pinGood.lng) : null,
    webExact: !!b.webExact,
    area: amount(b.area),
    lotArea: house ? amount(b.lotArea) : null,
    frontage: lot ? amount(b.frontage) : null,
    corner: lot ? !!b.corner : false,
    ridgeView: lot ? !!b.ridgeView : false,
    terrain: lot ? ((b.terrain as string | null) ?? null) : null,
    beds: rooms ? count(b.beds) : null,
    baths: rooms ? count(b.baths) : null,
    parking,
    parkingIncluded: condo && parking && parking > 0 ? ((b.parkingIncluded as string | null) ?? null) : null,
    storeys: house ? count(b.storeys) : null,
    floorLevel: condo ? count(b.floorLevel) : null,
    condition: house ? cond : null,
    yearBuilt: house ? count(b.yearBuilt) : null,
    furnishing: hasFurnish(info) ? furn : null,
    title: clean(b.title),
    description: keepLines(b.description),
    videoUrl: s(b.videoUrl).trim() ? fixUrl(s(b.videoUrl)) : null,
    tourUrl: s(b.tourUrl).trim() ? fixUrl(s(b.tourUrl)) : null,
    price: whole(b.price),
    priceHidden: !!b.priceHidden,
    agreementType: b.agreementType ?? null,
    agreementSignedOn: b.agreementSignedOn ?? null,
    agreementEndsOn: b.agreementEndsOn ?? null,
    commissionType: fixed,
    commissionValue: fixed && s(b.commissionValue).trim() ? Number(s(b.commissionValue).replace(/[₱,%\s]/g, '')) : null,
    sellerName: clean(b.sellerName),
    sellerEmail: clean(b.sellerEmail),
    sellerPhone: phone.digits ? phoneSaved(phone) : null,
    sellerPhoneCountry: phone.digits ? phone.country : null,
    sellerSocialPlatform: social?.platform ?? null,
    sellerSocialUrl: social?.url ?? null,
    sellerSocialUser: social?.user || null,
    teamNotes: clean(b.teamNotes),
  }
  if (data.commissionType === 'Fixed' && data.commissionValue !== null) data.commissionValue = Math.round(data.commissionValue as number)
  data.searchText = listingSearchText({
    code: o.current?.code ?? null, title: data.title as string | null, details, place: place.name,
    barangay: await brgyName(kind === 'Zone' ? barangay : relId(place.barangay)), city: city?.name ?? '', region: city?.region ?? null,
    phase: phase?.name ?? null, type: type.name, description: data.description as string | null, sellerName: data.sellerName as string | null,
    sellerEmail: data.sellerEmail as string | null, teamNotes: data.teamNotes as string | null, mode, status: o.status ?? o.current?.status ?? 'Draft',
  })
  return { data, check }
}

// ---------- History (part 09 §B) ----------

export const priceWords = (mode: Mode, p: number | null) => (p ? `${peso(p)}${mode === 'Rent' ? ' a month' : ''}` : 'no price')

export async function addHistory(ctx: Ctx, req: Req, listing: number, kind: string, text: string, enteredOn?: string) {
  const h = await ctx.payload.create({
    collection: 'comps-listing-history',
    data: { listing, kind: kind as 'status', text, createdBy: ctx.user.id, ...(enteredOn ? { enteredOn } : {}) },
    depth: 0,
    ...as(ctx, req),
  })
  return { id: h.id, enteredOn: h.enteredOn ?? enteredOn ?? manilaISO(), kind: h.kind, text: h.text } satisfies HistoryJSON
}

// ---------- same property (part 03 §6.1) ----------

type DupJSON = { id: number; code: string; status: Status; sellerName: string | null }

async function duplicatesOf(ctx: Ctx, req: Req, l: { id: number | null; placeId: number; phaseId: number | null; propertyKey: string | null }): Promise<DupJSON[]> {
  if (!l.propertyKey) return []
  const res = await ctx.payload.find({
    collection: 'comps-listings',
    where: { and: [{ place: { equals: l.placeId } }, { propertyKey: { equals: l.propertyKey } }, { status: { in: ['Draft', 'Active', 'Reserved'] } }] },
    depth: 0,
    pagination: false,
    ...as(ctx, req),
  })
  const pool = res.docs.map((d) => ({ id: d.id as number | null, status: d.status as Status, placeId: relId(d.place)!, phaseId: relId(d.phase), propertyKey: d.propertyKey ?? null, code: d.code ?? '', sellerName: d.sellerName ?? null }))
  return listingDuplicates({ ...l, status: 'Active' as Status, code: '', sellerName: null }, pool).map((d) => ({ id: d.id!, code: d.code, status: d.status, sellerName: d.sellerName }))
}

const duplicateWarning = (duplicates: DupJSON[]): Fail => ({ error: 'duplicate_warning', message: 'This property may already be listed', extra: { duplicates } })

// ---------- POST /api/listings (S1, S2) ----------

/** The next listing code from the sequence (v2 02 §4.5), drawn on the transaction's connection. */
async function nextCode(ctx: Ctx, req: Req): Promise<string> {
  return String((await txSql(ctx.payload, req, `select 'ZTP' || nextval('"cms"."comps_listing_code_seq"') as code`))[0].code)
}

export type ListingOut = { listing: ListingJSON; history: HistoryJSON[] }

/** What only the Respacio import may set: the mark that it was imported, the CRM's own code, the first History line, and work in the same transaction. */
export type ImportOptions = { code: string; createdText: string; after: (req: Req, listing: ListingJSON) => Promise<void> }

/** POST /api/listings: `publish` false saves a draft (S1), true publishes (S2) after the duplicate check. */
export async function createListing(ctx: Ctx, body: ListingBody & FileBody & { publish?: unknown; confirmDuplicate?: unknown }, imported?: ImportOptions): Promise<ListingOut | Fail> {
  const { publish, confirmDuplicate, photos, documents, ...input } = body
  if (typeof publish !== 'boolean' || (confirmDuplicate !== undefined && typeof confirmDuplicate !== 'boolean')) return { error: 'bad_request' }
  if (!filesShapeOk({ photos, documents })) return { error: 'bad_request' }
  if (input.mode === undefined || !listingShapeOk(input)) return { error: 'bad_request' }
  return inTx(ctx.payload, async (req) => {
    const byHand = input.dateListed !== undefined && input.dateListed !== null
    const built = await buildListing(ctx, req, input, { soft: !publish, current: null, byHand, status: publish ? 'Active' : 'Draft', imported: !!imported })
    if (isFail(built)) return built
    const today = manilaISO()
    if (publish && !confirmDuplicate) {
      const dups = await duplicatesOf(ctx, req, { id: null, placeId: built.data.place as number, phaseId: built.data.phase as number | null, propertyKey: built.data.propertyKey as string | null })
      if (dups.length) return duplicateWarning(dups)
    }
    const dateListed = publish ? (byHand ? (input.dateListed as string) : today) : byHand ? (input.dateListed as string) : null
    // The code comes from the sequence first, so the search text carries it from the start (the
    // insert trigger records it as used; it only draws one itself when none is given).
    const code = imported?.code ?? (await nextCode(ctx, req))
    const doc = await ctx.payload.create({
      collection: 'comps-listings',
      data: { ...built.data, code, searchText: `${code.toLowerCase()} | ${built.data.searchText}`, status: publish ? 'Active' : 'Draft', dateListed, dateListedByHand: byHand, createdOn: today, version: 1, imported: !!imported } as never,
      depth: 0,
      // The mark is refused from anyone else (CompsListings field access).
      ...(imported ? { context: { compsImport: true } } : {}),
      ...as(ctx, req),
    })
    const history: HistoryJSON[] = []
    if (publish) {
      await ctx.payload.create({ collection: 'comps-listing-periods', data: { listing: doc.id, startedOn: dateListed! }, depth: 0, ...as(ctx, req) })
      history.push(await addHistory(ctx, req, doc.id, 'status', `Listed at ${priceWords(built.data.mode as Mode, built.data.price as number | null)}`, dateListed!))
    } else history.push(await addHistory(ctx, req, doc.id, 'created', imported?.createdText ?? 'Draft created'))
    // Photos and documents picked in the form are claimed in the same transaction (03 §12).
    if (photos) {
      const f = await applyPhotos(ctx, req, doc.id, photos as PhotosInput)
      if (f) return f
    }
    if (documents) {
      const r = await applyDocuments(ctx, req, doc.id, { add: (documents as DocumentsInput).add })
      if (isFail(r)) return r
    }
    const listing = (await oneListing(ctx, req, doc.id))!
    await imported?.after(req, listing)
    return { listing, history }
  })
}

// ---------- PATCH /api/listings/{id} (S3, S15) ----------

/** Locks the listing for the transaction; null when it does not exist or is deleted. */
export async function lockListing(ctx: Ctx, req: Req, id: number): Promise<{ version: number; listing: ListingJSON } | null> {
  const version = await lockVersion(ctx.payload, req, 'comps_listings', id)
  if (version === null) return null
  const listing = await oneListing(ctx, req, id)
  return listing ? { version, listing } : null
}

/**
 * PATCH /api/listings/{id}: `{ version, changes, overwrite?, confirmDuplicate? }`; never `status`.
 * The changed fields are laid over the saved listing; the checks follow its status (draft and
 * soft saves skip the publish must-haves; a Closed sale with a live deal does not). A changed
 * date listed moves the first market period; price changes keep the previous price; the live deal
 * of a Closed sale follows (S15).
 */
export async function patchListing(ctx: Ctx, id: number, body: Partial<Record<(typeof LISTING_PATCH_KEYS)[number], unknown>>): Promise<ListingOut | Fail> {
  const version = typeof body.version === 'number' && Number.isInteger(body.version) && body.version > 0 ? body.version : null
  const changes = body.changes && typeof body.changes === 'object' && !Array.isArray(body.changes) ? (body.changes as ListingBody) : null
  if (!version || !changes || (body.overwrite !== undefined && typeof body.overwrite !== 'boolean') || (body.confirmDuplicate !== undefined && typeof body.confirmDuplicate !== 'boolean')) return { error: 'bad_request' }
  const { photos, documents, ...fieldChanges } = changes as ListingBody & FileBody
  if (Object.keys(fieldChanges).some((k) => !(LISTING_INPUT_KEYS as readonly string[]).includes(k)) || !listingShapeOk(fieldChanges)) return { error: 'bad_request' }
  if (!filesShapeOk({ photos, documents })) return { error: 'bad_request' }
  return inTx(ctx.payload, async (req) => {
    const locked = await lockListing(ctx, req, id)
    if (!locked) return { error: 'not_found' }
    const cur = locked.listing
    if (locked.version !== version && body.overwrite !== true) return { error: 'version_conflict', current: cur }
    const published = cur.status !== 'Draft'
    const soft = cur.status === 'Draft' || ((cur.status === 'Closed' || cur.status === 'Off') && !(cur.status === 'Closed' && cur.mode === 'Sale' && cur.liveDealId))
    const input: ListingBody = { ...listingToInput(cur), ...fieldChanges }
    const dateChanged = 'dateListed' in fieldChanges && fieldChanges.dateListed !== (cur.dateListedByHand || published ? cur.dateListed : null)
    const first = [...cur.marketPeriods].sort((a, b) => (a.startedOn < b.startedOn ? -1 : 1))[0]
    const saved: ListingInput['saved'] = {
      status: cur.status,
      mode: cur.mode,
      firstPeriodEnd: first?.endedOn ? { on: first.endedOn, reason: first.endReason ?? 'off_market' } : null,
    }
    // A published listing always has a date listed; a cleared box asks for it (row 15).
    const byHand = published ? dateChanged : input.dateListed !== null && input.dateListed !== undefined
    const built = await buildListing(ctx, req, input, { soft, current: cur, byHand: byHand || (published && dateChanged), saved })
    if (isFail(built)) return built
    const today = manilaISO()
    const live = cur.status === 'Active' || cur.status === 'Reserved'
    // A live listing moved onto a property already listed asks first (part 03 §5).
    const moved = built.data.place !== cur.placeId || built.data.phase !== cur.phaseId || built.data.propertyKey !== cur.propertyKey
    if (live && moved && body.confirmDuplicate !== true) {
      const after = await duplicatesOf(ctx, req, { id, placeId: built.data.place as number, phaseId: built.data.phase as number | null, propertyKey: built.data.propertyKey as string | null })
      const before = new Set((await duplicatesOf(ctx, req, { id, placeId: cur.placeId, phaseId: cur.phaseId, propertyKey: cur.propertyKey })).map((d) => d.id))
      if (after.some((d) => !before.has(d.id))) return duplicateWarning(after)
    }
    const data: Record<string, unknown> = { ...built.data }
    const history: HistoryJSON[] = []
    if (published) {
      const newPrice = built.data.price as number | null
      if (newPrice !== cur.price) {
        data.prevPrice = cur.price
        data.priceChangedOn = today
        history.push({ kind: 'price', text: `Price changed from ${priceWords(cur.mode, cur.price)} to ${priceWords(built.data.mode as Mode, newPrice)}` } as HistoryJSON)
      }
      if (built.data.priceHidden !== cur.priceHidden)
        history.push({ kind: 'price_hidden', text: built.data.priceHidden ? 'Price hidden on the website (Price upon request)' : 'Price shown on the website again' } as HistoryJSON)
      if (dateChanged) {
        const to = input.dateListed as string
        data.dateListed = to
        history.push({ kind: 'date_listed', text: `Date listed changed from ${fmtDate(cur.dateListed!)} to ${fmtDate(to)}` } as HistoryJSON)
      }
    } else {
      data.dateListed = byHand ? input.dateListed : null
      data.dateListedByHand = byHand
    }
    // A draft's too: its circle or pin is what the website shows from the day it is published.
    if (built.data.webExact !== cur.webExact)
      history.push({ kind: 'web_location', text: built.data.webExact ? 'Exact spot shown on the website' : 'Exact spot hidden on the website (area only)' } as HistoryJSON)
    await ctx.payload.update({ collection: 'comps-listings', id, data: data as never, depth: 0, ...as(ctx, req) })
    if (published && dateChanged && first) {
      const p = (await ctx.payload.find({ collection: 'comps-listing-periods', where: { and: [{ listing: { equals: id } }, { startedOn: { equals: first.startedOn } }] }, depth: 0, limit: 1, ...as(ctx, req) })).docs[0]
      if (p) await ctx.payload.update({ collection: 'comps-listing-periods', id: p.id, data: { startedOn: data.dateListed as string }, depth: 0, ...as(ctx, req) })
    }
    const written: HistoryJSON[] = []
    for (const h of history) written.push(await addHistory(ctx, req, id, h.kind, h.text))
    // Files added or removed in the form are saved with the listing (03 §5, S15 H23/H24).
    if (photos) {
      const f = await applyPhotos(ctx, req, id, photos as PhotosInput)
      if (f) return f
    }
    if (documents) {
      const r = await applyDocuments(ctx, req, id, documents as DocumentsInput)
      if (isFail(r)) return r
      written.push(...(await fileHistory(ctx, req, id, r)))
    }
    const after = (await oneListing(ctx, req, id))!
    // S15: a Closed sale's live deal follows the listing's facts in the same transaction.
    await syncLiveDeal(ctx, req, after)
    return { listing: after, history: written }
  })
}

// ---------- publish (S4), delete (S16), restore (S17) ----------

export const statusChanged = (code: string): Fail => ({ error: 'status_changed', message: `${code} was already changed by someone else. Open it again to check.` })

/**
 * POST /api/listings/{id}/publish: a Draft only (else 409 status_changed); every publish check
 * on the saved draft (422 names the first missing field, so the form opens on its step); the
 * duplicate check; then the date listed (today unless set by hand), a market period and H3.
 */
export async function publishListing(ctx: Ctx, id: number, body: Partial<Record<(typeof ACTION_KEYS)[number], unknown>>): Promise<ListingOut | Fail> {
  if (typeof body.version !== 'number' || (body.confirmDuplicate !== undefined && typeof body.confirmDuplicate !== 'boolean')) return { error: 'bad_request' }
  return inTx(ctx.payload, async (req) => {
    const locked = await lockListing(ctx, req, id)
    if (!locked) return { error: 'not_found' }
    const cur = locked.listing
    if (cur.status !== 'Draft') return statusChanged(cur.code)
    const built = await buildListing(ctx, req, listingToInput(cur), { soft: false, current: cur, byHand: cur.dateListedByHand, status: 'Active' })
    if (isFail(built)) return built
    if (body.confirmDuplicate !== true) {
      const dups = await duplicatesOf(ctx, req, { id, placeId: cur.placeId, phaseId: cur.phaseId, propertyKey: cur.propertyKey })
      if (dups.length) return duplicateWarning(dups)
    }
    const dateListed = cur.dateListedByHand && cur.dateListed ? cur.dateListed : manilaISO()
    await ctx.payload.update({ collection: 'comps-listings', id, data: { status: 'Active', dateListed, searchText: built.data.searchText as string }, depth: 0, ...as(ctx, req) })
    await ctx.payload.create({ collection: 'comps-listing-periods', data: { listing: id, startedOn: dateListed }, depth: 0, ...as(ctx, req) })
    const history = [await addHistory(ctx, req, id, 'status', 'Published')]
    return { listing: (await oneListing(ctx, req, id))!, history }
  })
}

/** DELETE /api/listings/{id}: soft delete; only `deletedAt` changes (always-true rule 9). */
export async function trashListing(ctx: Ctx, id: number): Promise<{ id: number } | Fail> {
  return inTx(ctx.payload, async (req) => {
    if (!(await lockListing(ctx, req, id))) return { error: 'not_found' }
    await ctx.payload.update({ collection: 'comps-listings', id, data: { deletedAt: new Date().toISOString() }, depth: 0, ...as(ctx, req) })
    return { id }
  })
}

/** POST /api/listings/{id}/restore: Undo; idempotent (part 03 §9). */
export async function restoreListing(ctx: Ctx, id: number): Promise<{ listing: ListingJSON } | Fail> {
  return inTx(ctx.payload, async (req) => {
    const cur = (await ctx.payload.find({ collection: 'comps-listings', where: { id: { equals: id } }, trash: true, depth: 0, limit: 1, ...as(ctx, req) })).docs[0]
    if (!cur) return { error: 'not_found' }
    if (cur.deletedAt) await ctx.payload.update({ collection: 'comps-listings', id, data: { deletedAt: null }, trash: true, depth: 0, ...as(ctx, req) })
    return { listing: (await oneListing(ctx, req, id))! }
  })
}

/** Days on market for the panel and the convenience fields (04 §3), from the summary. */
export const listingDom = (l: ListingJSON, today: string) => daysOnMarket({ status: l.status, dateListed: l.dateListed, periods: l.marketPeriods }, today)

/** GET /api/bootstrap (part 03 §3): Settings, deals, listings, and the Manila day the rules use. */
export async function loadFullBootstrap(ctx: Ctx): Promise<BootstrapJSON> {
  // The cursor is taken first, so a change made while loading comes again in the next sync.
  const cursor = new Date().toISOString()
  const [core, listings] = await Promise.all([loadBootstrap(ctx), loadListings(ctx)])
  return { ...core, listings, today: manilaISO(), cursor }
}

// ---------- the closed deal of a sold listing (02 §5 S7, S13 to S15, S18; decision 3) ----------

/** The listing as the deal builder reads it. */
export function listingForDeal(l: ListingJSON, type: TypeInfo): ListingForDeal {
  return {
    id: l.id, code: l.code, status: l.status, mode: l.mode, placeId: l.placeId, phaseId: l.phaseId, propertyKey: l.propertyKey, type, kind: null,
    area: l.area, lotArea: l.lotArea, lat: l.lat, lng: l.lng, title: l.title, description: l.description, price: l.price, prevPrice: l.prevPrice, priceChangedOn: l.priceChangedOn,
    dateListed: l.dateListed, createdOn: l.createdOn, reservedOn: l.reservedOn, closedPrice: l.closedPrice, closedOn: l.closedOn, offOn: l.offOn,
    agreementType: l.agreementType, agreementEndsOn: l.agreementEndsOn, compsDealRemoved: l.compsDealRemoved, photoCount: l.photoCount,
    hasAgreement: l.documentSlots.agreement > 0, periods: l.marketPeriods, typeId: l.typeId, details: l.propertyDetails, frontage: l.frontage,
    corner: l.corner, ridgeView: l.ridgeView, terrain: l.terrain, condition: l.condition, yearBuilt: l.yearBuilt, floorLevel: l.floorLevel,
    furnishing: l.furnishing, beds: l.beds, baths: l.baths, parking: l.parking, parkingIncluded: l.parkingIncluded, storeys: l.storeys,
    paymentMode: l.paymentMode, imported: l.imported, webExact: l.webExact,
  }
}

export async function typeInfoOf(ctx: Ctx, req: Req, typeId: number): Promise<TypeInfo> {
  const t = await ctx.payload.findByID({ collection: 'comps-property-types', id: typeId, depth: 0, ...as(ctx, req) })
  return { form: t.form, category: t.category }
}

/** The listing's days to sell as the database counts them (`comps_days_to_sell`), so the deal always matches at commit. */
export async function daysToSell(ctx: Ctx, req: Req, id: number): Promise<number> {
  return Number((await txSql(ctx.payload, req, `select "cms"."comps_days_to_sell"(${Math.trunc(id)}) as d`))[0].d)
}

/**
 * The deal record a sold listing makes or keeps in step (decision 3): place, type, area, pin,
 * sale and days to sell are the listing's; fields that do not fit the type are dropped. `keep`
 * is the deal's own note and code or link (S15: "keeping the deal's own notes, link and who
 * entered it"). Null when the listing makes no deal (not a sale, no price, no area or no pin).
 */
export async function listingDealData(ctx: Ctx, req: Req, l: ListingJSON, keep?: { note: string | null; code: string | null; link: string | null }): Promise<Record<string, unknown> | null> {
  const type = await typeInfoOf(ctx, req, l.typeId)
  const input = dealFromListing(listingForDeal(l, type), manilaISO())
  if (!input) return null
  const rec = buildRecord({ ...input, details: input.details ? input.details.slice(0, 120) : null, ...(keep ? { codeOrLink: keep.code || keep.link || null, note: keep.note } : {}) }, type)
  return {
    ...rec,
    // The listing's own six decimals (the pin text has five).
    lat: l.lat,
    lng: l.lng,
    dom: await daysToSell(ctx, req, l.id),
    location: l.placeId,
    legacyLocationName: null,
    propertyType: l.typeId,
    legacyTypeName: null,
    phase: l.phaseId,
    listing: l.id,
  }
}

/** S15 and S18: the live deal of a Closed sale follows the listing; no-op without one. */
export async function syncLiveDeal(ctx: Ctx, req: Req, l: ListingJSON): Promise<void> {
  if (!l.liveDealId || l.status !== 'Closed' || l.mode !== 'Sale') return
  const deal = await ctx.payload.findByID({ collection: 'comps-deals', id: l.liveDealId, depth: 0, ...as(ctx, req) })
  const data = await listingDealData(ctx, req, l, { note: deal.note ?? null, code: deal.code ?? null, link: deal.link ?? null })
  if (data) await ctx.payload.update({ collection: 'comps-deals', id: deal.id, data: data as never, depth: 0, ...as(ctx, req) })
}
