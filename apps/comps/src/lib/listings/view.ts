/**
 * The Listings screen's rules (v2 PRD 06a, 04 §2.8, §6.1, §7, §14, §15): the status tabs and their
 * counts, the bar (mode, price, type, Filters sheet), search, sorting, the card and panel text and
 * the empty states. Pure: the browser computes them from the bootstrap, tests call them directly.
 */
import type { CityJSON, LocationJSON, TypeJSON } from '../data'
import type { ListingJSON } from '../data-listings'
import { refKey, type TypeInfo } from '../deals'
import { activeDefs, passes, typeInfoOf, type ExactKey, type FRow, type Fx } from '../filters'
import { fmtDate, peso, pesoShort } from '../format'
import { needsAttention, listingDuplicates, lSash, type Attention, type Sash } from './attention'
import { daysOffNotCounted, daysOnMarket, finWord, furnWord, isoDays, OFF_REASONS, statusWord, type ListingFacts, type Mode, type OffReason } from './core'
import { safeHref, tourButton, videoButton } from './contact'
import { publishNeeds, type Need } from './needs'
import type { TipKey } from '../tips'
import { listingMatches, listingSearchText } from './search'
import { webWord } from './website'

// ---------- one row per listing ----------

/** A listing with what every part of the screen reads from it, built once per bootstrap. */
export type LRow = {
  l: ListingJSON
  type: TypeJSON | null
  info: TypeInfo
  place: LocationJSON | null
  city: CityJSON | null
  phase: string | null
  barangay: string | null
  facts: ListingFacts
  attention: Attention[]
  sash: Sash
  text: string
  frow: FRow
}

type Refs = { types: TypeJSON[]; locations: LocationJSON[]; cities: CityJSON[]; today: string }

const HOUSE: TypeInfo = { form: 'house', category: 'Residential' }

/** The rules' shape of a listing (part 04). */
export function factsOf(l: ListingJSON, info: TypeInfo, kind: ListingFacts['kind']): ListingFacts {
  return {
    id: l.id, code: l.code || null, status: l.status, mode: l.mode, placeId: l.placeId, phaseId: l.phaseId, propertyKey: l.propertyKey, type: info, kind, details: l.propertyDetails,
    area: l.area, lotArea: l.lotArea, frontage: l.frontage, lat: l.lat, lng: l.lng, title: l.title, description: l.description, price: l.price, prevPrice: l.prevPrice, priceChangedOn: l.priceChangedOn,
    dateListed: l.dateListed, createdOn: l.createdOn, reservedOn: l.reservedOn, closedPrice: l.closedPrice, closedOn: l.closedOn, offOn: l.offOn,
    agreementType: l.agreementType as ListingFacts['agreementType'], agreementEndsOn: l.agreementEndsOn, compsDealRemoved: l.compsDealRemoved,
    photoCount: l.photoCount, hasAgreement: l.documentSlots.agreement > 0, periods: l.marketPeriods, imported: l.imported, webExact: l.webExact,
  }
}

/** What the Filters sheet reads from a listing (04 §14). */
export function listingRow(l: ListingJSON, info: TypeInfo, today: string): FRow {
  const listed = l.status !== 'Draft' && l.dateListed && l.dateListed <= today ? isoDays(l.dateListed, today) : null
  return {
    type: { form: info.form }, area: l.area, lotArea: l.lotArea, frontage: l.frontage, beds: l.beds, baths: l.baths, parking: l.parking, floor: l.floorLevel,
    corner: l.corner, view: l.ridgeView ? 'Ridge view' : null, terrain: l.terrain, cond: l.condition, furn: l.furnishing, fin: null,
    ag: l.agreementType, pur: l.priceHidden && !!l.price, listedDays: listed,
  }
}

export function buildRows(listings: readonly ListingJSON[], refs: Refs): LRow[] {
  const types = new Map(refs.types.map((t) => [t.id, t]))
  const locs = new Map(refs.locations.map((l) => [l.id, l]))
  const cities = new Map(refs.cities.map((c) => [c.id, c]))
  const base = listings.map((l) => {
    const type = types.get(l.typeId) ?? null
    const info: TypeInfo = type ? { form: type.form, category: type.category } : HOUSE
    const place = locs.get(l.placeId) ?? null
    const city = place ? (cities.get(place.cityId) ?? null) : null
    const phase = l.phaseId === null ? null : (place?.phases.find((p) => p.id === l.phaseId)?.name ?? null)
    const brgyId = place?.kind === 'Zone' ? l.barangayId : (place?.barangayId ?? null)
    const barangay = brgyId === null ? null : (city?.barangays.find((b) => b.id === brgyId)?.name ?? null)
    return { l, type, info, place, city, phase, barangay, facts: factsOf(l, info, place?.kind ?? null) }
  })
  // Same property (04 §5): compare only listings at the same place with the same key.
  const byKey = new Map<string, ListingFacts[]>()
  for (const b of base) {
    if (!b.facts.propertyKey) continue
    const k = `${b.facts.placeId}|${b.facts.propertyKey}`
    byKey.set(k, [...(byKey.get(k) ?? []), b.facts])
  }
  return base.map((b) => {
    const peers = b.facts.propertyKey ? (byKey.get(`${b.facts.placeId}|${b.facts.propertyKey}`) ?? []) : []
    const attention = needsAttention(b.facts, refs.today, listingDuplicates(b.facts, peers))
    const text = listingSearchText({
      code: b.l.code || null, title: b.l.title, details: b.l.propertyDetails, place: b.place?.name ?? '', barangay: b.barangay, city: b.city?.name ?? '',
      region: b.city?.region ?? null, phase: b.phase, type: b.type?.name ?? '', description: b.l.description, sellerName: b.l.sellerName,
      sellerEmail: b.l.sellerEmail, teamNotes: b.l.teamNotes, mode: b.l.mode, status: b.l.status,
    })
    return { ...b, attention, sash: lSash(b.facts, refs.today, attention), text, frow: listingRow(b.l, b.info, refs.today) }
  })
}

// ---------- tabs ----------

export type LTab = 'active' | 'reserved' | 'drafts' | 'attention' | 'closed' | 'off' | 'all'
export const L_TABS: readonly { k: LTab; label: string }[] = [
  { k: 'active', label: 'Active' },
  { k: 'reserved', label: 'Reserved' },
  { k: 'drafts', label: 'Drafts' },
  { k: 'attention', label: 'Needs attention' },
  { k: 'closed', label: 'Sold or leased' },
  { k: 'off', label: 'Off market' },
  { k: 'all', label: 'All' },
]
const TAB_STATUS = { active: 'Active', reserved: 'Reserved', drafts: 'Draft', closed: 'Closed', off: 'Off' } as const

export const inTab = (r: LRow, tab: LTab) => (tab === 'all' ? true : tab === 'attention' ? r.attention.length > 0 : r.l.status === TAB_STATUS[tab])

// ---------- the bar ----------

export type LMode = '' | Mode
export type LBar = { mode: LMode; type: string; lo: number | null; hi: number | null; fx: Fx }
export const DEFAULT_LBAR: LBar = { mode: '', type: '', lo: null, hi: null, fx: {} }

export const typeKeyOfListing = (l: ListingJSON) => refKey({ id: l.typeId, name: '' })

/** The Filters button badge: the sheet filters on that fit the type (04 §14). */
export const lBadge = (bar: LBar, types: TypeJSON[]) => activeDefs(bar.fx, typeInfoOf(bar.type, types), 'listings').length

/** Anything set on the bar or in the box: shows "Clear" (06a §1). */
export const lBarOn = (bar: LBar, query: string, types: TypeJSON[]) => !!query.trim() || !!bar.mode || !!bar.type || bar.lo !== null || bar.hi !== null || lBadge(bar, types) > 0

/** The price filter (06a §3): a price is needed; at or above the minimum; at or below the maximum when there is one. */
export const priceIn = (price: number | null, lo: number | null, hi: number | null) =>
  lo === null && hi === null ? true : !!price && (lo === null || price >= lo) && (hi === null || price <= hi)

/** Does a row pass the bar and the search? `price: false` leaves the price out (the histogram). */
export function passesBar(r: LRow, bar: LBar, types: TypeJSON[], query: string, o: { price?: boolean } = {}): boolean {
  if (bar.mode && r.l.mode !== bar.mode) return false
  if (bar.type && typeKeyOfListing(r.l) !== bar.type) return false
  if (o.price !== false && !priceIn(r.l.price, bar.lo, bar.hi)) return false
  const act = activeDefs(bar.fx, typeInfoOf(bar.type, types), 'listings')
  if (!act.every((d) => passes(d, r.frow, bar.fx[d.k]!, !!bar.fx[`${d.k}x` as ExactKey]))) return false
  return listingMatches(query, r.text, r.l.propertyKey)
}

/** Every tab's count with the current bar and search, the tab itself left out (LST-002). */
export function tabCounts(rows: readonly LRow[], bar: LBar, types: TypeJSON[], query: string): Record<LTab, number> {
  const out = { active: 0, reserved: 0, drafts: 0, attention: 0, closed: 0, off: 0, all: 0 }
  for (const r of rows) {
    if (!passesBar(r, bar, types, query)) continue
    for (const t of L_TABS) if (inTab(r, t.k)) out[t.k]++
  }
  return out
}

// ---------- sorting (04 §15) ----------

export type LSort = 'newest' | 'oldest' | 'priceHi' | 'priceLo' | 'sizeHi' | 'sizeLo' | 'agreement'
export const L_SORTS: readonly (readonly [LSort, string])[] = [
  ['newest', 'Newest listed'],
  ['oldest', 'Oldest listed'],
  ['priceHi', 'Highest price'],
  ['priceLo', 'Lowest price'],
  ['sizeHi', 'Largest first'],
  ['sizeLo', 'Smallest first'],
  ['agreement', 'Agreement ends soonest'],
]

const listedDay = (l: ListingJSON) => l.dateListed ?? l.createdOn ?? ''
/** Newest listed first, then the newest row. */
const newest = (a: LRow, b: LRow) => (listedDay(a.l) === listedDay(b.l) ? b.l.id - a.l.id : listedDay(a.l) < listedDay(b.l) ? 1 : -1)

/** `lSortList`: missing values last whichever way; price sorts put sales before rentals; ties newest listed first. */
export function sortRows(rows: readonly LRow[], sort: LSort): LRow[] {
  const val = (r: LRow): number | string | null => {
    if (sort === 'priceHi' || sort === 'priceLo') return r.l.price || null
    if (sort === 'sizeHi' || sort === 'sizeLo') return r.l.area || null
    if (sort === 'agreement') return r.l.agreementEndsOn
    return null
  }
  if (sort === 'newest') return [...rows].sort(newest)
  if (sort === 'oldest') return [...rows].sort((a, b) => -newest(a, b))
  const dir = sort === 'priceLo' || sort === 'sizeLo' || sort === 'agreement' ? 1 : -1
  const price = sort === 'priceHi' || sort === 'priceLo'
  return [...rows].sort((a, b) => {
    const va = val(a)
    const vb = val(b)
    if (va === null || vb === null) return va === vb ? newest(a, b) : va === null ? 1 : -1
    if (price && a.l.mode !== b.l.mode) return a.l.mode === 'Sale' ? -1 : 1
    if (va === vb) return newest(a, b)
    return (va < vb ? -1 : 1) * dir
  })
}

// ---------- the price picker (04 §2.8) ----------

/** One bar per step gap: listings with a price in the tab and filters, the price filter left out. Heights in %. */
export function priceBins(prices: readonly number[], steps: readonly number[]): number[] {
  const n = Math.max(1, steps.length - 1)
  const bins = new Array<number>(n).fill(0)
  for (const p of prices) {
    let i = steps.findIndex((s, k) => k > 0 && p < s) - 1
    if (i < 0) i = p < steps[0] ? 0 : n - 1
    bins[Math.min(n - 1, i)]++
  }
  const max = Math.max(...bins)
  return bins.map((c) => (c ? 8 + (c / max) * 92 : 0))
}

// ---------- cards (06a §5) ----------

const cardCount = (n: number, top: number, unit: string) => (n >= top ? `${top}+ ${unit}` : `${n} ${unit}`)

/** "3 BR · 2 BA · 1 parking"; '' when none is set. */
export function roomFacts(l: Pick<ListingJSON, 'beds' | 'baths' | 'parking'>): string {
  const out: string[] = []
  if (l.beds !== null) out.push(l.beds === 0 ? 'Studio' : cardCount(l.beds, 5, 'BR'))
  if (l.baths !== null && l.baths > 0) out.push(cardCount(l.baths, 5, 'BA'))
  if (l.parking !== null && l.parking >= 1) out.push(cardCount(l.parking, 3, 'parking'))
  return out.join(' · ')
}

const n0 = (n: number) => Math.round(n).toLocaleString('en-US')

/** "580 sqm lot", "120 sqm lot · 90 sqm floor"; '' when no size. */
export function sizeFacts(l: Pick<ListingJSON, 'area' | 'lotArea'>, info: TypeInfo): string {
  if (info.form === 'lot') return l.area ? `${n0(l.area)} sqm lot` : ''
  const out: string[] = []
  if (info.form === 'house' && l.lotArea) out.push(`${n0(l.lotArea)} sqm lot`)
  if (l.area) out.push(`${n0(l.area)} sqm floor`)
  return out.join(' · ')
}

/** "{place}{ phase, not for condos}{ · details}". */
export const placeLine = (r: Pick<LRow, 'l' | 'place' | 'phase' | 'info'>) =>
  `${r.place?.name ?? ''}${r.phase && r.info.form !== 'condo' ? ` ${r.phase}` : ''}${r.l.propertyDetails ? ` · ${r.l.propertyDetails}` : ''}`

/** The card's screen reader name (06a §5). */
export function cardName(r: LRow, priceText: string): string {
  return [r.l.code, placeLine(r), statusWord(r.l.status, r.l.mode), priceText, r.l.priceHidden && r.l.price ? 'shown on the website as Price upon request' : '']
    .filter(Boolean)
    .join(', ')
}

/** The panel facts line (`lFacts`): rooms, sizes, and the frontage for lots. */
export function lFacts(r: Pick<LRow, 'l' | 'info'>): string {
  return [roomFacts(r.l), sizeFacts(r.l, r.info), r.info.form === 'lot' && r.l.frontage ? `${n0(r.l.frontage)} m frontage` : ''].filter(Boolean).join(' · ')
}

/** `lName(l)`: the code, or "This listing". */
export const lName = (l: Pick<ListingJSON, 'code'>) => l.code || 'This listing'

/** The status pill: the word and its class (05 §6.7). */
export function statusPill(l: Pick<ListingJSON, 'status' | 'mode'>): { text: string; cls: string } {
  const cls = { Active: 'st-active', Reserved: 'st-reserved', Draft: 'st-draft', Closed: 'sold', Off: 'st-off' }[l.status]
  return { text: statusWord(l.status, l.mode), cls }
}

// ---------- the list head and empty states (06a §5.1, §5.2) ----------

const TAB_WORD: Record<LTab, string> = { active: 'active', reserved: 'reserved', drafts: 'draft', attention: 'needs attention', closed: 'sold or leased', off: 'off-market', all: '' }

export function listSub(tab: LTab): string {
  if (tab === 'attention') return 'Listings with something to fix or follow up.'
  if (tab === 'all') return 'Every status.'
  return `Showing ${L_TABS.find((t) => t.k === tab)!.label.toLowerCase()}.`
}

export const countWords = (n: number, found: boolean) => `${n} listing${n === 1 ? '' : 's'}${found ? ' found' : ''}`

export type Empty = { title: string; line: string; button?: { text: string; tab?: LTab; add?: true } }

const TAB_EMPTY_LINE: Record<LTab, string> = {
  active: 'Published listings show here.',
  all: 'Published listings show here.',
  reserved: 'Listings marked reserved show here.',
  drafts: 'Drafts you save show here until they are published.',
  closed: 'Listings marked sold or leased show here.',
  off: 'Listings taken off the market show here.',
  attention: '',
}

/**
 * The empty state for a tab with nothing to show (06a §5.2). `counts` are the tab counts with the
 * current bar and search; `unfiltered` the counts with nothing set; `total` every listing.
 */
export function emptyState(tab: LTab, o: { total: number; filtered: boolean; query: string; unfiltered: Record<LTab, number> }): Empty {
  if (!o.total) return { title: 'No listings yet', line: 'Listings you add show up here and on the map.', button: { text: '+ Add a listing', add: true } }
  if (tab === 'attention' && !o.query.trim() && !o.filtered) return { title: 'Nothing needs attention', line: 'Agreements, missing photos and stale prices are all in order for these filters.' }
  if (o.filtered || o.query.trim()) {
    const q = o.query.trim()
    const word = tab === 'all' ? '' : `${TAB_WORD[tab]} `
    return { title: 'No matches', line: `No ${word}listings match these filters${q ? ` and “${q}”` : ''}.`, button: { text: 'Clear filters' } }
  }
  if (tab === 'attention') return { title: 'Nothing needs attention', line: 'Agreements, missing photos and stale prices are all in order for these filters.' }
  const order: LTab[] = ['active', 'reserved', 'drafts', 'closed', 'off']
  const next = order.find((t) => t !== tab && o.unfiltered[t] > 0)
  const n = next ? o.unfiltered[next] : 0
  return {
    title: `No ${TAB_WORD[tab]} listings`,
    line: TAB_EMPTY_LINE[tab],
    ...(next ? { button: { text: `See the ${n} ${TAB_WORD[next]} listing${n === 1 ? '' : 's'}`, tab: next } } : {}),
  }
}

// ---------- the panel (06a §7) ----------

const bedWord = (n: number) => (n === 0 ? 'Studio' : n >= 5 ? '5 or more' : String(n))
const bathWord = (n: number) => (n >= 5 ? '5 or more' : String(n))
const storeyWord = (n: number) => (n >= 4 ? '4 or more' : String(n))
function parkWord(n: number, incl: string | null): string {
  const base = n === 0 ? 'None' : n >= 3 ? '3 or more' : String(n)
  return n >= 1 && incl ? `${base}${incl === 'Included' ? ', included in the price' : ', sold separately'}` : base
}

/** Lot features: "Corner lot, Ridge view, Sloped" ("Irregular shape" for Irregular). */
export function lotFeatures(l: Pick<ListingJSON, 'corner' | 'ridgeView' | 'terrain'>): string {
  return [l.corner ? 'Corner lot' : '', l.ridgeView ? 'Ridge view' : '', l.terrain === 'Irregular' ? 'Irregular shape' : (l.terrain ?? '')].filter(Boolean).join(', ')
}

export type Row = { label: string; value: string; tip?: TipKey }

/** Overview rows in order, the empty ones left out (06a §7.3, LST-065). */
export function overviewRows(r: LRow, today: string): Row[] {
  const l = r.l
  const draft = l.status === 'Draft'
  const closed = l.status === 'Closed'
  const rent = l.mode === 'Rent'
  const lot = r.info.form === 'lot'
  const out: [string, string | null | undefined, TipKey?][] = [
    ['Listing code', l.code],
    ['Property type', r.type?.name],
    [draft ? 'Created' : 'Date listed', draft ? (l.createdOn ? fmtDate(l.createdOn) : null) : l.dateListed ? fmtDate(l.dateListed) : null],
  ]
  if (!draft) {
    const dom = daysOnMarket({ status: l.status, dateListed: l.dateListed, periods: l.marketPeriods }, today)
    out.push([closed ? (rent ? 'Days to lease' : 'Days to sell') : 'Days on market', dom === null ? null : String(dom)])
    const off = daysOffNotCounted({ periods: l.marketPeriods })
    out.push(['Days off the market, not counted', off > 0 ? String(off) : null])
  }
  out.push(['Subdivision or area', r.place?.name], ['Phase or tower', r.phase])
  const detailLabel = r.place?.kind === 'Zone' ? 'Street address' : r.info.form === 'condo' ? 'Unit number' : 'Block and lot'
  out.push([detailLabel, l.propertyDetails], ['Barangay', r.barangay], ['City', r.city?.name])
  // Only what is on the website, or will be, says how it shows there (issue #120 A1).
  if (l.lat !== null && !closed && l.status !== 'Off') out.push(['Website location', webWord(l.webExact), l.webExact ? 'webspot' : 'webarea'])
  out.push(['Lot area', lot ? (l.area ? `${n0(l.area)} sqm` : null) : r.info.form === 'house' && l.lotArea ? `${n0(l.lotArea)} sqm` : null])
  out.push(['Floor area', !lot && l.area ? `${n0(l.area)} sqm` : null])
  out.push(['Frontage', lot && l.frontage ? `${n0(l.frontage)} m` : null])
  out.push(
    ['Bedrooms', l.beds === null ? null : bedWord(l.beds)],
    ['Bathrooms', l.baths === null ? null : bathWord(l.baths)],
    ['Parking', l.parking === null ? null : parkWord(l.parking, l.parkingIncluded)],
    ['Storeys', l.storeys === null ? null : storeyWord(l.storeys)],
    ['Floor level', l.floorLevel === null ? null : String(l.floorLevel)],
    ['Lot features', lotFeatures(l)],
    ['Condition', l.condition],
    ['Furnishing', l.furnishing ? furnWord(l.furnishing) : null],
    ['Year built', l.yearBuilt === null ? null : String(l.yearBuilt)],
  )
  if (closed) {
    out.push([rent ? 'Rent agreed' : 'Sold price', l.closedPrice ? `${peso(l.closedPrice)}${rent ? ' a month' : ''}` : 'Not known'])
    out.push([rent ? 'Date leased' : 'Date sold', l.closedOn ? fmtDate(l.closedOn) : null])
    out.push(['Mode of payment', l.paymentMode ? finWord(l.paymentMode) : null])
  }
  if (l.status === 'Off') {
    out.push(['Off market since', l.offOn ? fmtDate(l.offOn) : null])
    out.push(['Reason', l.offReason ? (OFF_REASONS[l.offReason as OffReason]?.dialog ?? l.offReason) : null])
    out.push(['Note', l.offNote])
  }
  return out.flatMap(([label, value, tip]) => (value ? [{ label, value, ...(tip ? { tip } : {}) }] : []))
}

/** What a draft still needs before it can be published (issue #120 A4); nothing for any other listing. */
export function draftNeeds(r: Pick<LRow, 'l' | 'type' | 'place'>): Need[] {
  const l = r.l
  if (l.status !== 'Draft') return []
  return publishNeeds({
    mode: l.mode, form: r.type?.form ?? null, kind: r.place?.kind ?? null, hasPlace: !!r.place, hasPin: l.lat !== null && l.lng !== null, hasBarangay: !!l.barangayId,
    details: l.propertyDetails, area: l.area, lotArea: l.lotArea, frontage: l.frontage, title: l.title, price: l.price, agreementType: l.agreementType, imported: l.imported,
  })
}

/** The panel's price block numbers (06a §7.2 item 3). */
export function panelPrice(l: Pick<ListingJSON, 'mode' | 'price' | 'area'>): { main: string; small: string; empty: boolean } {
  if (!l.price) return { main: l.mode === 'Rent' ? 'No rent yet' : 'No price yet', small: '', empty: true }
  if (l.mode === 'Rent') return { main: peso(l.price), small: 'a month', empty: false }
  const pp = l.area ? l.price / l.area : 0
  return { main: peso(l.price), small: pp >= 0.5 ? `${peso(pp)} / sqm` : '', empty: false }
}

/** The card price: `pesoShort` for sales, `peso` + "/mo" for rentals (06a §5). */
export const cardPrice = (l: Pick<ListingJSON, 'mode' | 'price'>) => (!l.price ? null : l.mode === 'Rent' ? peso(l.price) : pesoShort(l.price))

/** A media link only becomes a button when it is http(s) (06a §7.2 item 2). */
export function mediaLink(url: string | null, what: 'video' | 'tour'): { href: string; text: string } | null {
  const href = safeHref(url)
  if (!href) return null
  return { href, text: what === 'video' ? videoButton(href) : tourButton(href) }
}

/** History, newest first; an imported listing with none gets "Listed[ at …]" (06a §7.3). */
export function historyLines(l: Pick<ListingJSON, 'dateListed' | 'price' | 'mode'>, rows: readonly { id: number; enteredOn: string; text: string }[]): { key: string; date: string; text: string }[] {
  if (rows.length)
    return [...rows]
      .map((h, i) => ({ h, i }))
      .sort((a, b) => (a.h.enteredOn === b.h.enteredOn ? b.i - a.i : a.h.enteredOn < b.h.enteredOn ? 1 : -1))
      .map(({ h }) => ({ key: String(h.id), date: fmtDate(h.enteredOn), text: h.text }))
  if (!l.dateListed) return []
  return [{ key: 'listed', date: fmtDate(l.dateListed), text: `Listed${l.price ? ` at ${peso(l.price)}${l.mode === 'Rent' ? ' a month' : ''}` : ''}` }]
}
