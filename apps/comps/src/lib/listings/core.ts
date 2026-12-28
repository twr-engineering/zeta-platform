/**
 * Listing rules shared by the browser and the server (v2 PRD part 04): the shape the rules read,
 * days on market (§3) and the stored-value labels (§9). Pure: no Payload, no React.
 */
import type { TypeInfo } from '../deals'
import type { Form, Kind } from '../settings'

export type Status = 'Draft' | 'Active' | 'Reserved' | 'Closed' | 'Off'
export type Mode = 'Sale' | 'Rent'
export type Period = { startedOn: string; endedOn: string | null }

/** What the rules read from a listing. The API's listing JSON (L3) is a superset. */
export type ListingFacts = {
  id: number | null
  code: string | null
  status: Status
  mode: Mode
  placeId: number
  phaseId: number | null
  propertyKey: string | null
  type: TypeInfo
  /** Subdivision, or Zone for an area outside subdivisions. */
  kind: Kind | null
  details: string | null
  area: number | null
  lotArea: number | null
  frontage: number | null
  lat: number | null
  lng: number | null
  title: string | null
  description: string | null
  price: number | null
  prevPrice: number | null
  priceChangedOn: string | null
  dateListed: string | null
  createdOn: string
  reservedOn: string | null
  closedPrice: number | null
  closedOn: string | null
  offOn: string | null
  agreementType: 'Exclusive' | 'Non-exclusive' | null
  agreementEndsOn: string | null
  compsDealRemoved: boolean
  photoCount: number
  hasAgreement: boolean
  /** Brought in from Respacio (issue #120 A3). */
  imported: boolean
  /** The website shows the exact pin, not a circle. */
  webExact: boolean
  periods: Period[]
}

/** Whole days from ISO day `a` to ISO day `b` (Manila days, no time of day; 04 §2.9). */
export const isoDays = (a: string, b: string): number => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000)

/**
 * Days on market (04 §3, BR-019): the days in all market periods, an open one counted to today.
 * Never shown for a draft or a date listed in the future; never negative; never restarts.
 */
export function daysOnMarket(l: Pick<ListingFacts, 'status' | 'dateListed' | 'periods'>, today: string): number | null {
  if (l.status === 'Draft' || !l.dateListed || l.dateListed > today) return null
  let total = 0
  for (const p of l.periods) total += isoDays(p.startedOn, p.endedOn ?? today)
  return Math.max(0, total)
}

/** The gaps between market periods: "Days off the market, not counted" (04 §3). */
export function daysOffNotCounted(l: Pick<ListingFacts, 'periods'>): number {
  const ps = [...l.periods].sort((a, b) => (a.startedOn < b.startedOn ? -1 : 1))
  let off = 0
  for (let i = 1; i < ps.length; i++) if (ps[i - 1].endedOn) off += Math.max(0, isoDays(ps[i - 1].endedOn!, ps[i].startedOn))
  return off
}

/** The status word (04 §9): Closed reads Sold or Leased, Off reads Off market. */
export const statusWord = (status: Status, mode: Mode): string => (status === 'Closed' ? (mode === 'Rent' ? 'Leased' : 'Sold') : status === 'Off' ? 'Off market' : status)

const FIN_WORDS: Record<string, string> = { 'Bank loan': 'Bank financing', 'Pag-IBIG': 'Pag-IBIG financing', 'In-house or developer financing': 'In-house financing' }
export const finWord = (v: string | null) => (v ? (FIN_WORDS[v] ?? v) : '')
export const furnWord = (v: string | null) => (v === 'Furnished' ? 'Fully furnished' : (v ?? ''))
export const kindWord = (kind: string) => (kind === 'Zone' ? 'Area' : kind)

export type OffReason = 'Withdrawn by seller' | 'Agreement expired' | 'Sold or leased by others' | 'Other'
/** The off-market reason in the dialog and in History (04 §9). */
export const OFF_REASONS: Record<OffReason, { dialog: string; history: string }> = {
  'Withdrawn by seller': { dialog: 'Withdrawn by the seller', history: 'withdrawn by seller' },
  'Agreement expired': { dialog: 'Listing agreement expired', history: 'agreement expired' },
  'Sold or leased by others': { dialog: 'Sold or leased by someone else', history: 'sold or leased by others' },
  Other: { dialog: 'Other', history: 'other' },
}

/** "lot" or "floor": the price-basis area of a form (04 §2.1). */
export const areaWord = (form: Form) => (form === 'lot' ? 'lot' : 'floor')
