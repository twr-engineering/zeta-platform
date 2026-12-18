/**
 * The stepped listing form's rules (v2 PRD 06b, 04 §8, §12, §13, §16): the form's values as typed,
 * what each step still needs, the step marks, the counters, the pin suggestion, the body the API
 * takes and which fields changed. Pure: the form and the unit tests call them.
 */
import type { LocationJSON, TypeJSON } from '../data'
import type { ListingBody, ListingJSON } from '../data-listings'
import { hasFurnish, hasParking, hasRooms, type TypeInfo } from '../deals'
import { parsePin, pinOk, type Form } from '../settings'
import { phoneRead, phoneSpaced, type Country, type Platform } from './contact'
import { checkListing, type ListingCheck, type ListingInput } from './check'
import type { Mode, Status } from './core'

export type LForm = {
  mode: Mode
  typeId: number | null
  pin: string
  placeId: number | null
  /** Picked by hand: the pin no longer changes it (06b §5). */
  placeManual: boolean
  /** The location hint under the place picker (04 §12). */
  hint: string
  hintWarn: boolean
  barangayId: number | null
  phaseId: number | null
  details: string
  area: string
  lotArea: string
  frontage: string
  corner: boolean
  ridgeView: boolean
  terrain: string
  beds: number | null
  baths: number | null
  parking: number | null
  storeys: number | null
  parkingIncluded: string
  floorLevel: string
  yearBuilt: string
  condition: string
  furnishing: string
  title: string
  description: string
  videoUrl: string
  tourUrl: string
  price: string
  priceHidden: boolean
  dateListedByHand: boolean
  dateListed: string
  agreementType: '' | 'Exclusive' | 'Non-exclusive'
  agreementSignedOn: string
  agreementEndsOn: string
  commissionType: 'Rate' | 'Fixed'
  commissionValue: string
  sellerName: string
  sellerEmail: string
  phoneCountry: Country
  phone: string
  socialPlatform: Platform
  social: string
  teamNotes: string
}

export function blankForm(typeId: number | null): LForm {
  return {
    mode: 'Sale', typeId, pin: '', placeId: null, placeManual: false, hint: '', hintWarn: false, barangayId: null, phaseId: null, details: '', area: '', lotArea: '', frontage: '',
    corner: false, ridgeView: false, terrain: '', beds: null, baths: null, parking: null, storeys: null, parkingIncluded: '', floorLevel: '', yearBuilt: '',
    condition: '', furnishing: '', title: '', description: '', videoUrl: '', tourUrl: '', price: '', priceHidden: false, dateListedByHand: false,
    dateListed: '', agreementType: '', agreementSignedOn: '', agreementEndsOn: '', commissionType: 'Rate', commissionValue: '', sellerName: '',
    sellerEmail: '', phoneCountry: 'PH', phone: '', socialPlatform: 'Facebook', social: '', teamNotes: '',
  }
}

const str = (v: number | string | null | undefined) => (v === null || v === undefined ? '' : String(v))
const commas = (n: number | null) => (n === null ? '' : Math.round(n).toLocaleString('en-US'))

/** A saved listing as the form's values (06b §13). */
export function formFromListing(l: ListingJSON): LForm {
  const phone = phoneRead(l.sellerPhone, (l.sellerPhoneCountry as Country | null) ?? null)
  return {
    mode: l.mode, typeId: l.typeId, pin: l.lat !== null && l.lng !== null ? `${l.lat.toFixed(5)}, ${l.lng.toFixed(5)}` : '', placeId: l.placeId,
    placeManual: true, hint: '', hintWarn: false, barangayId: l.barangayId, phaseId: l.phaseId, details: l.propertyDetails ?? '', area: str(l.area), lotArea: str(l.lotArea),
    frontage: str(l.frontage), corner: l.corner, ridgeView: l.ridgeView, terrain: l.terrain ?? '', beds: l.beds, baths: l.baths, parking: l.parking,
    storeys: l.storeys, parkingIncluded: l.parkingIncluded ?? '', floorLevel: str(l.floorLevel), yearBuilt: str(l.yearBuilt), condition: l.condition ?? '',
    furnishing: l.furnishing ?? '', title: l.title ?? '', description: l.description ?? '', videoUrl: l.videoUrl ?? '', tourUrl: l.tourUrl ?? '',
    price: commas(l.price), priceHidden: l.priceHidden, dateListedByHand: l.dateListedByHand, dateListed: l.dateListed ?? '',
    agreementType: (l.agreementType as LForm['agreementType']) ?? '', agreementSignedOn: l.agreementSignedOn ?? '', agreementEndsOn: l.agreementEndsOn ?? '',
    commissionType: l.mode === 'Rent' ? 'Fixed' : ((l.commissionType as 'Rate' | 'Fixed' | null) ?? 'Rate'),
    commissionValue: l.commissionValue === null ? '' : l.commissionType === 'Fixed' || l.mode === 'Rent' ? commas(l.commissionValue) : String(l.commissionValue),
    sellerName: l.sellerName ?? '', sellerEmail: l.sellerEmail ?? '', phoneCountry: phone.country, phone: phoneSpaced(phone),
    socialPlatform: (l.sellerSocial?.platform as Platform) ?? 'Facebook',
    social: l.sellerSocial ? (l.sellerSocial.platform === 'Other' ? l.sellerSocial.url : l.sellerSocial.user || l.sellerSocial.url) : '', teamNotes: l.teamNotes ?? '',
  }
}

/** The API's listing input from the form (part 03 §5). The server clears what does not fit the type. */
export function formBody(f: LForm): ListingBody {
  const rent = f.mode === 'Rent'
  return {
    mode: f.mode, typeId: f.typeId, placeId: f.placeId, barangayId: f.barangayId, phaseId: f.phaseId, propertyDetails: f.details.replace(/[\r\n]+/g, ' ') || null,
    pin: f.pin.trim() || null, area: f.area.trim() || null, lotArea: f.lotArea.trim() || null, frontage: f.frontage.trim() || null, corner: f.corner,
    ridgeView: f.ridgeView, terrain: f.terrain || null, beds: f.beds, baths: f.baths, parking: f.parking, storeys: f.storeys,
    parkingIncluded: f.parkingIncluded || null, floorLevel: f.floorLevel.trim() || null, yearBuilt: f.yearBuilt.trim() || null,
    condition: f.condition || null, furnishing: f.furnishing || null, title: f.title || null, description: f.description || null,
    videoUrl: f.videoUrl.trim() || null, tourUrl: f.tourUrl.trim() || null, price: f.price.trim() || null, priceHidden: f.priceHidden,
    dateListed: f.dateListedByHand || f.dateListed ? f.dateListed || null : null, agreementType: f.agreementType || null,
    agreementSignedOn: f.agreementSignedOn || null, agreementEndsOn: f.agreementEndsOn || null,
    commissionType: f.commissionValue.trim() ? (rent ? 'Fixed' : f.commissionType) : null, commissionValue: f.commissionValue.trim() || null,
    sellerName: f.sellerName || null, sellerEmail: f.sellerEmail || null, sellerPhoneCountry: f.phoneCountry, sellerPhone: f.phone.trim() || null,
    sellerSocialPlatform: f.socialPlatform, sellerSocialInput: f.social.trim() || null, teamNotes: f.teamNotes || null,
  }
}

/** The keys whose value differs from the loaded form: what a PATCH sends (06b §11.1). */
export function changedBody(f: LForm, loaded: LForm): ListingBody {
  const a = formBody(f)
  const b = formBody(loaded)
  const out: ListingBody = {}
  for (const k of Object.keys(a) as (keyof ListingBody)[]) if (JSON.stringify(a[k]) !== JSON.stringify(b[k])) out[k] = a[k]
  return out
}

/** Has anything been typed? (the leave guard, 06b §12) */
export const formDirty = (f: LForm, loaded: LForm) => JSON.stringify(formBody(f)) !== JSON.stringify(formBody(loaded))

// ---------- what a type shows (06b §6) ----------

export const fits = (t: TypeInfo) => ({
  lot: t.form === 'lot',
  house: t.form === 'house',
  condo: t.form === 'condo',
  rooms: hasRooms(t),
  parking: hasParking(t),
  furnish: hasFurnish(t),
})

// ---------- what publishing needs (06b §10.1) ----------

export type Step = 1 | 2 | 3 | 4 | 5 | 6 | 7
export type Need = { label: string; field: string; step: Step }

/** The field each check message and Fix link points to, and its step. */
export const FIELD_STEP: Record<string, Step> = {
  mode: 1, typeId: 1,
  pin: 2, placeId: 2, barangayId: 2, phaseId: 2, details: 2, propertyDetails: 2,
  area: 3, lotArea: 3, frontage: 3, yearBuilt: 3, floorLevel: 3,
  photos: 4, title: 4, description: 4, videoUrl: 4, tourUrl: 4,
  price: 5,
  agreement: 6, agreementType: 6, agreementSignedOn: 6, agreementEndsOn: 6, commissionValue: 6, sellerName: 6, phone: 6, sellerPhone: 6,
  email: 6, sellerEmail: 6, social: 6, sellerSocialInput: 6, teamNotes: 6,
  dateListed: 7, review: 7,
}

export type FormCtx = { info: TypeInfo; kind: 'Subdivision' | 'Zone' | null; soft: boolean }

/** `lfNeedList`: the publish must-haves still missing, in step order; none for a soft save. */
export function needList(f: LForm, c: FormCtx): Need[] {
  if (c.soft) return []
  const out: Need[] = []
  const pin = parsePin(f.pin)
  if (!pin || !pinOk(pin)) out.push({ label: 'Map pin', field: 'pin', step: 2 })
  if (!f.placeId) out.push({ label: 'Subdivision or area', field: 'placeId', step: 2 })
  if (c.kind === 'Zone' && !f.barangayId) out.push({ label: 'Barangay', field: 'barangayId', step: 2 })
  if (!f.details.trim() && (c.info.form === 'condo' || c.kind === 'Subdivision')) out.push({ label: c.info.form === 'condo' ? 'Unit number' : 'Block and lot', field: 'details', step: 2 })
  const num = (s: string) => Number(s.replace(/[,\s]/g, ''))
  if (!(num(f.area) > 0)) out.push({ label: c.info.form === 'lot' ? 'Lot area' : 'Floor area', field: 'area', step: 3 })
  if (c.info.form === 'house' && !(num(f.lotArea) > 0)) out.push({ label: 'Lot area', field: 'lotArea', step: 3 })
  if (c.info.form === 'lot' && c.kind === 'Zone' && !(num(f.frontage) > 0)) out.push({ label: 'Frontage', field: 'frontage', step: 3 })
  if (f.title.trim().length < 5) out.push({ label: 'Title', field: 'title', step: 4 })
  if (!(num(f.price) > 0)) out.push({ label: f.mode === 'Rent' ? 'Monthly rent' : 'Asking price', field: 'price', step: 5 })
  return out
}

const lc = (s: string) => s.charAt(0).toLowerCase() + s.slice(1)

/** Under a step's name: "Add {a}", "Add {a} and {b}", "Add {a}, {b} and {n} more" (06b §2). */
export function stepNeedText(needs: readonly Need[]): string {
  const w = needs.map((n) => lc(n.label))
  if (!w.length) return ''
  if (w.length === 1) return `Add ${w[0]}`
  if (w.length === 2) return `Add ${w[0]} and ${w[1]}`
  return `Add ${w[0]}, ${w[1]} and ${w.length - 2} more`
}

/** "To publish, add {item}, {item} and {item}." at the top of a step (06b §10.1). */
export function stepNoteItems(needs: readonly Need[]): string[] {
  return needs.map((n) => lc(n.label))
}

/** When each step is ticked (06b §2): `photos`, `agreement` are counts the form knows. */
export function stepDone(f: LForm, c: FormCtx, o: { photos: number; agreementFiles: number }): Record<Step, boolean> {
  const num = (s: string) => Number(s.replace(/[,\s]/g, ''))
  return {
    1: f.typeId !== null,
    2: !!f.pin.trim() && !!f.placeId && (c.kind === 'Zone' ? !!f.barangayId : c.kind === 'Subdivision' ? !!f.details.trim() : true),
    3: num(f.area) > 0 && (c.info.form !== 'house' || num(f.lotArea) > 0),
    4: o.photos > 0 && f.title.trim().length >= 5,
    5: num(f.price) > 0,
    6: !!f.agreementType && o.agreementFiles > 0,
    7: false,
  }
}

/** The shared validation's input from the form (04 §8.1). */
export function checkInput(f: LForm, c: FormCtx, today: string, saved?: ListingInput['saved']): ListingInput {
  return {
    soft: c.soft, mode: f.mode, form: c.info.form, pin: f.pin, placeId: f.placeId, kind: c.kind, barangayId: c.kind === 'Zone' ? f.barangayId : null,
    details: f.details, area: f.area, lotArea: f.lotArea, frontage: f.frontage, price: f.price, dateListedByHand: f.dateListedByHand,
    dateListed: f.dateListed, title: f.title, yearBuilt: f.yearBuilt, floorLevel: f.floorLevel, agreementSignedOn: f.agreementSignedOn,
    agreementEndsOn: f.agreementEndsOn, commissionType: f.commissionValue.trim() ? (f.mode === 'Rent' ? 'Fixed' : f.commissionType) : null,
    commissionValue: f.commissionValue, phoneCountry: f.phoneCountry, phone: f.phone, email: f.sellerEmail, socialPlatform: f.socialPlatform,
    social: f.social, videoUrl: f.videoUrl, tourUrl: f.tourUrl, today, saved,
  }
}

/** Run the checks; the field names come back as the form's own. */
export function checkForm(f: LForm, c: FormCtx, today: string): ListingCheck | null {
  return checkListing(checkInput(f, c, today))
}

/** A server field name as the form's (03 §5 sends the input key names). */
export const formField = (f: string | undefined | null): string | null =>
  !f ? null : f === 'propertyDetails' ? 'details' : f === 'sellerPhone' ? 'phone' : f === 'sellerEmail' ? 'email' : f === 'sellerSocialInput' ? 'social' : f

// ---------- counters (04 §13) ----------

export type CounterKey = 'beds' | 'baths' | 'parking' | 'storeys'
export const COUNTERS: Record<CounterKey, { label: string; noun: string; zero: string | null; top: number; topText: string }> = {
  beds: { label: 'Bedrooms', noun: 'bedrooms', zero: 'Studio', top: 5, topText: '5+' },
  baths: { label: 'Bathrooms', noun: 'bathrooms', zero: null, top: 5, topText: '5+' },
  parking: { label: 'Parking slots', noun: 'parking slots', zero: 'None', top: 3, topText: '3+' },
  storeys: { label: 'Storeys', noun: 'storeys', zero: null, top: 4, topText: '4+' },
}

/** Studio only for condos. */
const zeroOf = (k: CounterKey, condo: boolean) => (k === 'beds' && !condo ? null : COUNTERS[k].zero)

/** "Not set", "Studio", "None", "3", "5+". */
export function counterText(k: CounterKey, v: number | null, condo: boolean): string {
  if (v === null) return 'Not set'
  if (v === 0) return zeroOf(k, condo) ?? '0'
  return v >= COUNTERS[k].top ? COUNTERS[k].topText : String(v)
}

/** Plus from not set goes to 1; minus from 1 to Studio or None where the list has it, else not set. */
export function counterStep(k: CounterKey, v: number | null, dir: 1 | -1, condo: boolean): number | null {
  const top = COUNTERS[k].top
  const zero = zeroOf(k, condo) !== null
  if (dir === 1) return v === null ? 1 : v >= top ? v : v + 1
  if (v === null) return null
  if (v > top) return top - 1
  if (v === 1) return zero ? 0 : null
  if (v === 0) return null
  return v - 1
}
export const counterCanDown = (v: number | null) => v !== null
export const counterCanUp = (k: CounterKey, v: number | null) => v === null || v < COUNTERS[k].top

// ---------- the pin suggestion (04 §12) ----------

export type Suggest = { placeId: number | null | undefined; hint: string; warn: boolean }

const km = (m: number) => (Math.round(m / 100) / 10).toFixed(1)

/**
 * `lfSuggest`: until a place is picked by hand, the nearest shown place within 1,500 m. A place
 * picked by hand stays; a pin over 3 km from it gets the far-pin hint. `placeId: undefined` keeps
 * the current place.
 */
export function suggestPlace(
  pin: { lat: number; lng: number },
  places: readonly Pick<LocationJSON, 'id' | 'lat' | 'lng' | 'hidden'>[],
  manual: number | null,
  dist: (a: { lat: number; lng: number }, b: { lat: number; lng: number }) => number,
): Suggest {
  if (manual !== null) {
    const p = places.find((x) => x.id === manual)
    const d = p ? dist(pin, p) : 0
    return { placeId: undefined, hint: d > 3000 ? `the pin is ${km(d)} km from its map center, check the pin` : '', warn: d > 3000 }
  }
  let best: { id: number; d: number } | null = null
  for (const p of places) {
    if (p.hidden) continue
    const d = dist(pin, p)
    if (!best || d < best.d) best = { id: p.id, d }
  }
  if (!best || best.d > 1500) return { placeId: null, hint: 'no saved place near the pin, choose one or add it in Settings', warn: true }
  if (best.d <= 500) return { placeId: best.id, hint: 'suggested from the pin, change it if wrong', warn: false }
  return { placeId: best.id, hint: `nearest saved place is ${km(best.d)} km away, check it is right`, warn: true }
}

/**
 * The phase hint (04 §12): listings and deals at the place with a phase and a pin within 150 m,
 * each weighted 1 / (distance + 30); one phase with 65% or more of the weight is named.
 */
export function phaseHint(
  pin: { lat: number; lng: number },
  peers: readonly { phaseId: number; lat: number; lng: number }[],
  phases: readonly { id: number; name: string }[],
  dist: (a: { lat: number; lng: number }, b: { lat: number; lng: number }) => number,
): { phaseId: number; text: string } | null {
  const w = new Map<number, number>()
  let total = 0
  for (const p of peers) {
    const d = dist(pin, p)
    if (d > 150) continue
    const x = 1 / (d + 30)
    w.set(p.phaseId, (w.get(p.phaseId) ?? 0) + x)
    total += x
  }
  for (const [id, x] of w) {
    if (x / total < 0.65) continue
    const ph = phases.find((p) => p.id === id)
    if (ph) return { phaseId: id, text: `Listings near this pin are in ${ph.name}.` }
  }
  return null
}

// ---------- type tiles (04 §16) ----------

/** The shown types (plus the listing's own when hidden); past 9, the 6 most used plus the current one, and a "More types" tile. */
export function typeTiles(types: readonly TypeJSON[], current: number | null): { tiles: TypeJSON[]; more: TypeJSON[] } {
  const shown = types.filter((t) => !t.hidden || t.id === current)
  if (shown.length <= 9) return { tiles: shown, more: [] }
  const used = [...shown].sort((a, b) => b.listingCount + b.dealCount - (a.listingCount + a.dealCount))
  const top = used.slice(0, 6)
  const cur = shown.find((t) => t.id === current)
  if (cur && !top.includes(cur)) top[5] = cur
  const order = shown.filter((t) => top.includes(t))
  return { tiles: order, more: shown.filter((t) => !top.includes(t)) }
}

// ---------- labels (06b §5, §6, §8) ----------

export function detailsLabel(kind: 'Subdivision' | 'Zone' | null, form: Form): { label: string; placeholder: string } {
  if (kind === 'Zone') return { label: 'Street address, optional', placeholder: 'Such as Purok 3, Tiano Street' }
  if (form === 'condo') return { label: 'Unit number', placeholder: 'Such as 12F Unit 1203' }
  return { label: 'Block and lot', placeholder: 'Such as B22 L27' }
}

/** The step names (06b §2); step 6 reads "Owner" for rentals. */
export function stepNames(mode: Mode): Record<Step, { name: string; short: string }> {
  const rent = mode === 'Rent'
  return {
    1: { name: 'What it is', short: 'Type' },
    2: { name: 'Where it is', short: 'Place' },
    3: { name: 'Details', short: 'Details' },
    4: { name: 'Photos and description', short: 'Photos' },
    5: { name: 'Price', short: 'Price' },
    6: { name: rent ? 'Owner and agreement' : 'Seller and agreement', short: rent ? 'Owner' : 'Seller' },
    7: { name: 'Review', short: 'Review' },
  }
}

/** Status words in the same-property note: "a draft", "active", "reserved". */
export const dupWords = (s: Status) => (s === 'Draft' ? 'a draft' : s === 'Active' ? 'active' : s === 'Reserved' ? 'reserved' : s.toLowerCase())

/** A sold or off-market listing without a live closed deal saves soft and needs nothing to publish (04 §8.1, 06b §10.1). */
export const softListing = (status: Status | null, liveDeal: boolean) => (status === 'Closed' || status === 'Off') && !liveDeal
