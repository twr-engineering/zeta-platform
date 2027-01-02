/**
 * Closed deals and Market rates list rules (app PRD §6.3, §7.1.2–7.1.6, §8.3, §8.7, §8.15):
 * the filter bar, the Filters sheet definitions (FDEFS), search, sort, slider ranges and
 * confidence. Pure functions over the §14.3 deal objects; function names follow the
 * reference build so the two can be compared.
 */
import type { DealJSON, TypeJSON } from './data'
import type { Form } from './settings'
import { FIN_OPTS, FURN_OPTS, COND_OPTS, LEGACY_TYPE, hasFurnish, hasRooms, propertyKey, refKey, type TypeInfo } from './deals'
import { MIN_DEALS, pctSorted } from './stats'

// ---------- filter bar (§6.3) ----------

export const PERIODS = [
  ['3', 'Last 3 months'],
  ['6', 'Last 6 months'],
  ['12', 'Last 12 months'],
  ['24', 'Last 24 months'],
  ['9999', 'Any time'],
] as const
export const DEFAULT_PERIOD = '24'

/** `months(d)`: (today − d) / 30.44 days, both calendar dates in Asia/Manila (§8.15). */
export function months(date: string, today: string): number {
  const days = (Date.parse(`${today}T00:00:00Z`) - Date.parse(`${date}T00:00:00Z`)) / 86_400_000
  return days / 30.44
}

/**
 * The earliest date inside "sold within N months" (NFR-002: one date per filter change instead of
 * parsing every deal's date). months(d) <= N ⇔ days(d) <= 30.44·N; deal dates are whole days, so
 * the cutoff is today − ⌊30.44·N⌋ days, and `date >= cutoff` (ISO strings sort as dates) is exact.
 */
export function periodCutoff(today: string, n: number): string {
  if (n >= 9999) return '0000-01-01'
  const t = Date.parse(`${today}T00:00:00Z`) - Math.floor(30.44 * n) * 86_400_000
  return new Date(t).toISOString().slice(0, 10)
}

/** Filter-bar keys of a deal's place and type: refKey (`id:5`, or `name:…` for a name not in Settings). */
export const locKeyOf = (d: DealJSON) => refKey(d.location)
export const typeKeyOf = (d: DealJSON) => refKey(d.type)

/** The capabilities of the type picked in the bar: Settings row, or a name not in Settings (a Residential house). */
export function typeInfoOf(typeKey: string, types: TypeJSON[]): TypeInfo | null {
  if (!typeKey) return null
  const t = types.find((x) => `id:${x.id}` === typeKey)
  return t ? { form: t.form, category: t.category } : LEGACY_TYPE
}

// ---------- the Filters sheet (§7.1.6) ----------

export type Range = [number, number]
export type FxValue = string | Range
export type FKey = 'larea' | 'farea' | 'fin' | 'front' | 'feat' | 'terrain' | 'beds' | 'cbeds' | 'baths' | 'park' | 'cpark' | 'cond' | 'furn' | 'floor' | 'ag' | 'pur' | 'recent'
/**
 * What a filter reads from a record. A closed deal is one as it is; a listing is mapped to one
 * (`listingRow` in lib/listings/view). The last three are for listings only.
 */
export type FRow = {
  type: { form: Form }
  area: number | null
  lotArea: number | null
  frontage: number | null
  beds: number | null
  baths: number | null
  parking: number | null
  floor: number | null
  corner: boolean
  view: string | null
  terrain: string | null
  cond: string | null
  furn: string | null
  fin: string | null
  ag?: string | null
  /** Price upon request with a price. */
  pur?: boolean
  /** Days since the date listed; null for drafts and dates in the future. */
  listedDays?: number | null
}
/** Which screen's sheet a filter is on (v2 04 §14): both when unset. */
export type FScope = 'deals' | 'listings'
/** The count filters, which have a "Use exact match" tick stored as the key plus `x` (v2 04 §14). */
export type CountKey = 'beds' | 'cbeds' | 'baths' | 'park' | 'cpark'
export type ExactKey = `${CountKey}x`
export type Fx = Partial<Record<FKey, FxValue> & Record<ExactKey, '1'>>
type When = 'all' | 'lotOrHouse' | 'built' | 'lot' | 'house' | 'condo' | 'houseRooms' | 'rooms' | 'parkHouse' | 'furnish'

export type FDef = {
  k: FKey
  label: string
  when: When
  kind: 'range' | 'choice' | 'select'
  /** [value, label]; a select's first option is "Any" (''). Choice buttons have no "Any". */
  opts?: readonly (readonly [string, string])[]
  /** Count filters: the labels with "Use exact match" ticked, in the same order as `opts`. */
  exact?: readonly string[]
  /** The value a slider reads from a deal (lots: area; houses: lotArea…). */
  range?: (d: FRow) => number | null
  test?: (d: FRow, v: string, exact: boolean) => boolean
  only?: FScope
}

/**
 * A count filter: at least n, or with "Use exact match" exactly n with the top choice meaning that
 * many or more. A choice of 0 (Studio, None) always means exactly 0.
 */
const count = (pick: (d: FRow) => number | null, top: number) => (d: FRow, v: string, exact: boolean) => {
  const x = pick(d)
  if (x === null || x === undefined) return false
  const n = Number(v)
  if (n === 0) return x === 0
  if (!exact || n >= top) return x >= n
  return x === n
}
const bandIn = (pick: (d: FRow) => number | null, lo: number, hi: number) => (d: FRow, v: string) => {
  const x = pick(d)
  if (!(x && x > 0)) return false
  return v === 'a' ? x < lo : v === 'b' ? x >= lo && x <= hi : x > hi
}
const any = (opts: readonly (readonly [string, string])[]) => [['', 'Any'] as const, ...opts]

export const FDEFS: readonly FDef[] = [
  { k: 'larea', label: 'Lot area (sqm)', when: 'lotOrHouse', kind: 'range', range: (d) => (d.type.form === 'lot' ? d.area : d.lotArea) },
  { k: 'farea', label: 'Floor area (sqm)', when: 'built', kind: 'range', range: (d) => (d.type.form === 'lot' ? null : d.area) },
  { k: 'beds', label: 'Bedrooms', when: 'houseRooms', kind: 'choice', opts: [['1', '1+'], ['2', '2+'], ['3', '3+'], ['4', '4+'], ['5', '5+']], exact: ['1', '2', '3', '4', '5+'], test: count((d) => d.beds, 5) },
  { k: 'cbeds', label: 'Bedrooms', when: 'condo', kind: 'choice', opts: [['0', 'Studio'], ['1', '1 BR+'], ['2', '2 BR+'], ['3', '3 BR+']], exact: ['Studio', '1 BR', '2 BR', '3 BR+'], test: count((d) => d.beds, 3) },
  { k: 'baths', label: 'Bathrooms', when: 'rooms', kind: 'choice', opts: [['1', '1+'], ['2', '2+'], ['3', '3+'], ['4', '4+']], exact: ['1', '2', '3', '4+'], test: count((d) => d.baths, 4) },
  { k: 'park', label: 'Parking slots', when: 'parkHouse', kind: 'choice', opts: [['0', 'None'], ['1', '1+'], ['2', '2+'], ['3', '3+']], exact: ['None', '1', '2', '3+'], test: count((d) => d.parking, 3) },
  { k: 'cpark', label: 'Parking slots', when: 'condo', kind: 'choice', opts: [['0', 'None'], ['1', '1+'], ['2', '2+']], exact: ['None', '1', '2+'], test: count((d) => d.parking, 2) },
  { k: 'front', label: 'Frontage', when: 'lot', kind: 'choice', opts: [['a', 'Under 15 m'], ['b', '15 to 25 m'], ['c', 'Over 25 m']], test: bandIn((d) => d.frontage, 15, 25) },
  { k: 'feat', label: 'Lot features', when: 'lot', kind: 'choice', opts: [['corner', 'Corner lot'], ['ridge', 'Ridge view']], test: (d, v) => (v === 'corner' ? d.corner : d.view === 'Ridge view') },
  { k: 'terrain', label: 'Terrain and shape', when: 'lot', kind: 'choice', opts: [['Flat', 'Flat'], ['Sloped', 'Sloped'], ['Irregular', 'Irregular']], test: (d, v) => d.terrain === v },
  {
    k: 'floor', label: 'Floor level', when: 'condo', kind: 'choice', opts: [['a', '1 to 10'], ['b', '11 to 20'], ['c', '21 and up']],
    test: (d, v) => (!d.floor ? false : v === 'a' ? d.floor <= 10 : v === 'b' ? d.floor > 10 && d.floor <= 20 : d.floor > 20),
  },
  { k: 'cond', label: 'Condition', when: 'house', kind: 'select', opts: any(COND_OPTS), test: (d, v) => d.cond === v },
  { k: 'furn', label: 'Furnishing', when: 'furnish', kind: 'select', opts: any(FURN_OPTS), test: (d, v) => d.furn === v },
  { k: 'fin', label: 'Mode of payment', when: 'all', kind: 'select', opts: any(FIN_OPTS), test: (d, v) => d.fin === v, only: 'deals' },
  { k: 'ag', label: 'Agreement type', when: 'all', kind: 'choice', opts: [['Exclusive', 'Exclusive'], ['Non-exclusive', 'Non-exclusive']], test: (d, v) => d.ag === v, only: 'listings' },
  { k: 'pur', label: 'Price on the website', when: 'all', kind: 'choice', opts: [['shown', 'Shown'], ['hidden', 'Price upon request']], test: (d, v) => (v === 'hidden' ? !!d.pur : !d.pur), only: 'listings' },
  {
    k: 'recent', label: 'Listed', when: 'all', kind: 'choice', opts: [['7', 'Last 7 days'], ['30', 'Last 30 days'], ['90', 'Last 90 days'], ['old', '90+ days']],
    test: (d, v) => (d.listedDays === null || d.listedDays === undefined ? false : v === 'old' ? d.listedDays > 90 : d.listedDays <= Number(v)),
    only: 'listings',
  },
]

const inScope = (d: FDef, scope: FScope) => !d.only || d.only === scope

/** The note at the top of the sheet with no type picked (v2 06a, K8: one note, only with no type). */
export const NO_TYPE_NOTE =
  'More filters appear when you pick a property type from the “Any type” menu on the filter bar, like frontage for lots, condition for houses and floor level for condos.'

/** `fitsType()`: which filters show for the type picked in the bar (null: Any type, v2 04 §14). */
export function fitsType(def: FDef, t: TypeInfo | null): boolean {
  if (def.when === 'all') return true
  if (!t) return def.when === 'lotOrHouse' || def.when === 'built' || def.when === 'houseRooms' || def.when === 'rooms' || def.when === 'parkHouse'
  switch (def.when) {
    case 'furnish': return hasFurnish(t)
    case 'lotOrHouse': return t.form !== 'condo'
    case 'built': return t.form !== 'lot'
    case 'lot': return t.form === 'lot'
    case 'house': case 'parkHouse': return t.form === 'house'
    case 'condo': return t.form === 'condo'
    case 'houseRooms': return t.form === 'house' && hasRooms(t)
    case 'rooms': return hasRooms(t)
  }
}

/** A new type keeps the choices that still fit and drops the rest, with their exact ticks (v2 04 §14). */
export function keepFitting(fx: Fx, t: TypeInfo | null): Fx {
  const out: Fx = {}
  for (const d of FDEFS) {
    if (!fitsType(d, t) || fx[d.k] === undefined) continue
    out[d.k] = fx[d.k]
    const x = `${d.k}x` as ExactKey
    if (d.exact && fx[x]) out[x] = fx[x]
  }
  return out
}

const RANK = { range: 0, choice: 1, select: 2 } as const
/** The sheet's sections: sliders, then choice buttons, then selects, FDEFS order inside each. */
export const visibleDefs = (t: TypeInfo | null, scope: FScope = 'deals') =>
  FDEFS.map((d, i) => [d, i] as const)
    .filter(([d]) => fitsType(d, t) && inScope(d, scope))
    .sort((a, b) => RANK[a[0].kind] - RANK[b[0].kind] || a[1] - b[1])
    .map(([d]) => d)

/** The sheet filters that are on and visible for the type: the badge count (§6.3). */
export const activeDefs = (fx: Fx, t: TypeInfo | null, scope: FScope = 'deals') =>
  FDEFS.filter((d) => fitsType(d, t) && inScope(d, scope) && fx[d.k] !== undefined && fx[d.k] !== '')

/** Does a record pass one sheet filter? A filter leaves out records where the detail was not recorded. */
export function passes(def: FDef, d: FRow, v: FxValue, exact = false): boolean {
  if (def.kind === 'range') {
    const a = def.range!(d)
    const [lo, hi] = v as Range
    return !!a && a > 0 && a >= lo && a <= hi
  }
  return def.test!(d, v as string, exact)
}

export type BarState = { fLoc: string; fType: string; fPeriod: string; fx: Fx }
export const DEFAULT_BAR: BarState = { fLoc: '', fType: '', fPeriod: DEFAULT_PERIOD, fx: {} }

/** `filtered()`: the bar and the sheet, before search (the Market rates list). */
export function filtered<T extends DealJSON>(deals: T[], bar: BarState, types: TypeJSON[], today: string): T[] {
  const t = typeInfoOf(bar.fType, types)
  const act = activeDefs(bar.fx, t)
  const cutoff = periodCutoff(today, Number(bar.fPeriod))
  return deals.filter(
    (d) =>
      (!bar.fLoc || locKeyOf(d) === bar.fLoc) &&
      (!bar.fType || typeKeyOf(d) === bar.fType) &&
      d.date >= cutoff &&
      act.every((def) => passes(def, d, bar.fx[def.k]!, !!bar.fx[`${def.k}x` as ExactKey])),
  )
}

/** How many filters are off their defaults: drives "Clear filters" (§6.3). */
export function filtersOn(bar: BarState, types: TypeJSON[]): number {
  const bars = (bar.fLoc ? 1 : 0) + (bar.fType ? 1 : 0) + (bar.fPeriod !== DEFAULT_PERIOD ? 1 : 0)
  return bars + badgeCount(bar, types)
}

/** The Filters button badge: the sheet filters that are on and fit the type. */
export const badgeCount = (bar: BarState, types: TypeJSON[]) => activeDefs(bar.fx, typeInfoOf(bar.fType, types)).length

// ---------- search (§8.7) ----------

export const squash = (x: unknown) => String(x ?? '').toLowerCase().replace(/[^a-z0-9]/g, '')
export const searchText = (d: DealJSON) =>
  [d.details, d.code, d.link, d.note, d.location.name, d.type.name, d.location.kind === 'Zone' ? 'area' : 'subdivision']
    .map((x) => String(x ?? '').toLowerCase())
    .join(' | ')

/**
 * `searched()`: the block and lot typed any way ("blk 1 lot 4" finds "B1 L4", as on Listings), or every
 * word matches, plainly or with punctuation removed.
 */
export function searched<T extends DealJSON>(list: T[], query: string): T[] {
  const words = query
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => ({ w, sq: squash(w) }))
  if (!words.length) return list
  const qk = propertyKey(query)
  const byKey = qk.length >= 3 && /\d/.test(qk)
  return list.filter((d) => {
    const { t, tq, key } = haystack(d)
    if (byKey && key.startsWith(qk)) return true
    return words.every(({ w, sq }) => t.includes(w) || (!!sq && tq.includes(sq)))
  })
}

/**
 * A deal's search text, built once per deal object (NFR-002: 20,000 deals per keystroke). Deals
 * from the store are never mutated, an edit replaces the object, so the cache cannot go stale.
 */
const HAY = new WeakMap<DealJSON, { t: string; tq: string; key: string }>()

/** Fill the search-text cache ahead of the first search. */
export function warmSearch(deals: DealJSON[]): void {
  for (const d of deals) haystack(d)
}
function haystack(d: DealJSON) {
  let h = HAY.get(d)
  if (!h) {
    const t = searchText(d)
    h = { t, tq: squash(t), key: propertyKey(d.details) }
    HAY.set(d, h)
  }
  return h
}

// ---------- sort (§7.1.4) ----------

export type SortKey = 'date' | 'pp' | 'size' | 'lot' | 'floor'
export type SortDir = 'asc' | 'desc'
export const SORT_OPTS: { v: `${SortKey}:${SortDir}`; label: string; split?: true }[] = [
  { v: 'date:desc', label: 'Newest first' },
  { v: 'date:asc', label: 'Oldest first' },
  { v: 'pp:desc', label: 'Highest per sqm' },
  { v: 'pp:asc', label: 'Lowest per sqm' },
  { v: 'size:desc', label: 'Largest first' },
  { v: 'size:asc', label: 'Smallest first' },
  { v: 'lot:desc', label: 'Largest lot first', split: true },
  { v: 'lot:asc', label: 'Smallest lot first', split: true },
  { v: 'floor:desc', label: 'Largest floor first', split: true },
  { v: 'floor:asc', label: 'Smallest floor first', split: true },
]

/** `sortVal()`: date sold, price per sqm, the price-basis area, or the lot area (lots: area). */
export function sortVal(d: DealJSON, k: SortKey): number {
  if (k === 'date') return Date.parse(d.date)
  if (k === 'pp') return d.pp
  if (k === 'size' || k === 'floor') return d.area
  return d.type.form === 'lot' ? d.area : (d.lotArea ?? 0)
}

/** Ties sort newest first. */
export function sortList<T extends DealJSON>(list: T[], k: SortKey, dir: SortDir): T[] {
  const s = dir === 'asc' ? 1 : -1
  // ISO dates compare as strings; numeric keys are read once per deal, not once per comparison.
  const cmpDate = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)
  return list
    .map((d, i) => ({ d, i, v: k === 'date' ? 0 : sortVal(d, k) }))
    .sort((a, b) => (k === 'date' ? cmpDate(a.d.date, b.d.date) : a.v - b.v) * s || cmpDate(b.d.date, a.d.date) || a.i - b.i)
    .map((x) => x.d)
}

/** The split view: exactly one house-form type picked (§7.1.4). */
export const isSplit = (t: TypeInfo | null, fType: string) => !!fType && t?.form === 'house'

export const LIMIT = 20

// ---------- slider ranges (§7.1.6) ----------

export type RangeInfo = { min: number; max: number; step: number; bins: number[]; n: number }

/**
 * `rangeInfo()` (v2 04 §2.12): ends from every deal of the picked type (every deal when none is
 * picked) in the pool, not only the filtered ones, rounded out to the step; 24-bin histogram.
 */
export function rangeInfo<R extends FRow>(def: FDef, deals: readonly R[], fType: string, t: TypeInfo | null, keyOf?: (r: R) => string): RangeInfo {
  const key = keyOf ?? ((r: R) => typeKeyOf(r as unknown as DealJSON))
  const vals = (fType ? deals.filter((d) => key(d) === fType) : deals).map((d) => def.range!(d)).filter((a): a is number => !!a && a > 0)
  let lo: number
  let hi: number
  if (vals.length >= 2) {
    lo = Math.min(...vals)
    hi = Math.max(...vals)
  } else {
    // With no type the defaults cover both forms: lots and houses for lot area, condos and houses for floor area.
    const dflt = def.k === 'larea' ? (!t ? [50, 5000] : t.form === 'lot' ? [100, 5000] : [50, 1000]) : !t ? [15, 1000] : t.form === 'condo' ? [15, 200] : [30, 1000]
    lo = Math.min(dflt[0], ...vals)
    hi = Math.max(dflt[1], ...vals)
  }
  const span = hi - lo
  const step = span <= 150 ? 5 : span <= 600 ? 10 : span <= 3000 ? 50 : 100
  lo = Math.floor(lo / step) * step
  hi = Math.ceil(hi / step) * step
  if (hi === lo) hi = lo + step
  const bins = new Array<number>(24).fill(0)
  for (const a of vals) bins[Math.min(23, Math.floor(((a - lo) / (hi - lo)) * 24))]++
  return { min: lo, max: hi, step, bins, n: vals.length }
}

const fmtN = (n: number) => Math.round(n).toLocaleString('en-US')
export const rangeText = (info: RangeInfo, a: number, b: number) =>
  a <= info.min && b >= info.max ? 'Any' : a <= info.min ? `Up to ${fmtN(b)}` : b >= info.max ? `${fmtN(a)} and up` : `${fmtN(a)} to ${fmtN(b)}`

/** Clamp to the ends and swap if crossed; the full span turns the filter off (undefined). */
export function clampRange(info: RangeInfo, lo: number, hi: number): Range | undefined {
  let a = Math.max(info.min, Math.min(lo, info.max))
  let b = Math.max(info.min, Math.min(hi, info.max))
  if (a > b) [a, b] = [b, a]
  return a <= info.min && b >= info.max ? undefined : [a, b]
}

// ---------- confidence (§8.3) ----------

export type Confidence = { lvl: 'High' | 'Medium' | 'Low'; n: number; spread: number }
export function confidence(vals: number[]): Confidence | null {
  const n = vals.length
  if (n < MIN_DEALS) return null
  const s = vals.slice().sort((a, b) => a - b)
  const med = pctSorted(s, 0.5)
  const spread = (pctSorted(s, 0.75) - pctSorted(s, 0.25)) / med
  const lvl = n >= 10 && spread <= 0.15 ? 'High' : n >= 7 && spread <= 0.25 ? 'Medium' : 'Low'
  return { lvl, n, spread }
}

/** `confReason(c, noun)`: "{only }{n} {noun}, {spread words}". */
export const confReason = (c: Confidence, noun: string) =>
  `${c.n < 10 ? 'only ' : ''}${c.n} ${noun}, ${c.spread > 0.25 ? 'prices spread widely' : c.spread > 0.15 ? 'prices fairly spread' : 'prices close together'}`
