/**
 * Listings search (v2 PRD 04 §6.1, BR-022) and the closed deal made from a sold listing (02 §5
 * S7, S12 to S14; decision 3). Pure.
 */
import { pinText } from '../format'
import { propertyKey, type DealInput } from '../deals'
import { squash } from '../filters'
import { daysOnMarket, statusWord, type ListingFacts, type Mode, type Status } from './core'

/** Short names the team types for a city (04 §6.1). */
export const CITY_SHORT: Record<string, string> = { 'Cagayan de Oro City': 'cdo' }

export type SearchFields = {
  code: string | null
  title: string | null
  details: string | null
  place: string
  barangay: string | null
  city: string
  region: string | null
  phase: string | null
  type: string
  description: string | null
  sellerName: string | null
  sellerEmail: string | null
  teamNotes: string | null
  mode: Mode
  status: Status
}

/** The stored search text: lower case, joined with " | ". Phone numbers are never in it. */
export function listingSearchText(f: SearchFields): string {
  return [
    f.code, f.title, f.details, f.place, f.barangay, f.city, CITY_SHORT[f.city], f.region, f.phase, f.type, f.description,
    f.sellerName, f.sellerEmail, f.teamNotes, f.mode === 'Rent' ? 'rent' : 'sale', statusWord(f.status, f.mode),
  ]
    .filter((x) => x !== null && x !== undefined && x !== '')
    .map((x) => String(x).toLowerCase())
    .join(' | ')
}

/**
 * Does a listing match the query? 1: the query's property key (3 or more characters, with a
 * digit) starts the listing's key; or 2: every word is in the text, plainly or squashed.
 * Symbols are plain text (no regular expressions).
 */
export function listingMatches(query: string, text: string, key: string | null): boolean {
  const q = query.trim()
  if (!q) return true
  const qk = propertyKey(q)
  if (qk.length >= 3 && /\d/.test(qk) && key && key.startsWith(qk)) return true
  const t = text.toLowerCase()
  const tq = squash(t)
  return q
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((w) => t.includes(w) || (!!squash(w) && tq.includes(squash(w))))
}

/** What a closed deal takes from a listing besides its place, type, area and pin. */
export type ListingForDeal = ListingFacts & {
  typeId: number
  details: string | null
  frontage: number | null
  corner: boolean
  ridgeView: boolean
  terrain: string | null
  condition: string | null
  yearBuilt: number | null
  floorLevel: number | null
  furnishing: string | null
  beds: number | null
  baths: number | null
  parking: number | null
  parkingIncluded: string | null
  storeys: number | null
  paymentMode: string | null
}

const COND = new Set(['Brand new', 'Good', 'Needs repair'])
const FURN = new Set(['Furnished', 'Semi-furnished', 'Unfurnished', 'Bare'])

/**
 * `dealFromListing` (02 §5 S7, decision 3): the closed deal a sold sale makes, as deal input. Its
 * price and date are the sale's, its days on market the listing's days to sell, its last asking
 * price the listing's price; free-text condition or furnishing the deal lists do not hold are
 * left out. Null when no deal is made: not a sale, no sold price, no area, or no pin.
 */
export function dealFromListing(l: ListingForDeal, today: string): (DealInput & { listingId: number | null; phaseId: number | null }) | null {
  if (l.mode !== 'Sale' || !l.closedPrice || !l.closedOn || !l.area || l.lat === null || l.lng === null) return null
  return {
    listingId: l.id,
    phaseId: l.phaseId,
    locationId: l.placeId,
    typeId: l.typeId,
    pin: pinText(l.lat, l.lng),
    details: l.details,
    area: l.area,
    lotArea: l.lotArea,
    frontage: l.frontage,
    price: l.closedPrice,
    date: l.closedOn,
    codeOrLink: l.code,
    corner: l.corner,
    ridgeView: l.ridgeView,
    terrain: l.terrain,
    cond: l.condition && COND.has(l.condition) ? l.condition : null,
    year: l.yearBuilt,
    floor: l.floorLevel,
    furn: l.furnishing && FURN.has(l.furnishing) ? l.furnishing : null,
    beds: l.beds,
    baths: l.baths,
    parking: l.parking,
    parkIncl: l.parkingIncluded,
    storeys: l.storeys,
    fin: l.paymentMode,
    asking: l.price,
    dom: daysOnMarket({ status: 'Closed', dateListed: l.dateListed, periods: l.periods }, today),
  }
}
