/**
 * Same property (04 §5), Needs attention (§7.1), the card label (§7.3) and the Comps line
 * (§7.4). Pure; the browser and the server call the same functions.
 */
import { fmtDate } from '../format'
import { isoDays, type ListingFacts } from './core'

const LIVE = new Set(['Draft', 'Active', 'Reserved'])

/**
 * `listingDuplicates` (04 §5, BR-021): other live listings (not deleted, Draft, Active or
 * Reserved) at the same place with the same non-empty property key, not in two different phases
 * (a missing phase on either side still matches). Sold and off-market listings never count.
 */
export function listingDuplicates<T extends Pick<ListingFacts, 'id' | 'status' | 'placeId' | 'phaseId' | 'propertyKey'>>(l: T, others: readonly T[]): T[] {
  if (!l.propertyKey) return []
  return others.filter(
    (o) =>
      o.id !== l.id &&
      LIVE.has(o.status) &&
      o.placeId === l.placeId &&
      o.propertyKey === l.propertyKey &&
      (o.phaseId === null || l.phaseId === null || o.phaseId === l.phaseId),
  )
}

export type AttentionIcon = 'calendar' | 'camera' | 'tag' | 'pin' | 'document' | 'ruler' | 'clock' | 'copy'
/** Where a Fix button opens: a form step and field, the Review step, or nothing. */
export type Fix = { step: 2 | 3 | 4 | 5 | 6; field: string } | { review: true } | null
export type Attention = { key: string; text: string; icon: AttentionIcon; fix: Fix }

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

/**
 * `needsAttention(listing, today)` (04 §7.1, BR-023), in the table's order. Sold and off-market
 * listings never show any. `dups` are the listing's possible duplicates (their codes).
 */
export function needsAttention(l: ListingFacts, today: string, dups: readonly { code: string | null }[] = []): Attention[] {
  if (l.status === 'Closed' || l.status === 'Off') return []
  const out: Attention[] = []
  const live = l.status === 'Active' || l.status === 'Reserved'
  if (live && l.agreementEndsOn) {
    const n = isoDays(today, l.agreementEndsOn)
    const fix: Fix = { step: 6, field: 'agreementEndsOn' }
    if (n < 0) out.push({ key: 'agreementEnded', text: `Agreement ended ${fmtDate(l.agreementEndsOn)}`, icon: 'calendar', fix })
    else if (n === 0) out.push({ key: 'agreementToday', text: 'Agreement ends today', icon: 'calendar', fix })
    else if (n <= 30) out.push({ key: 'agreementSoon', text: `Agreement ends in ${plural(n, 'day')}`, icon: 'calendar', fix })
  }
  if (live) {
    const missing: { word: string; icon: AttentionIcon; fix: Fix }[] = []
    if (!l.photoCount) missing.push({ word: 'photos', icon: 'camera', fix: { step: 4, field: 'photos' } })
    if (!l.price) missing.push({ word: 'price', icon: 'tag', fix: { step: 5, field: 'price' } })
    if (l.lat === null || l.lng === null) missing.push({ word: 'map pin', icon: 'pin', fix: { step: 2, field: 'pin' } })
    if (!(l.title ?? '').trim()) missing.push({ word: 'title', icon: 'document', fix: { step: 4, field: 'title' } })
    if (!l.area) missing.push({ word: l.type.form === 'lot' ? 'lot area' : 'floor area', icon: 'ruler', fix: { step: 3, field: 'area' } })
    if (missing.length) out.push({ key: 'missing', text: `No ${missing.map((m) => m.word).join(', ')}`, icon: missing[0].icon, fix: missing[0].fix })
  }
  if (l.status === 'Reserved' && l.reservedOn) {
    const n = isoDays(l.reservedOn, today)
    if (n > 30) out.push({ key: 'reserved', text: `Reserved for ${n} days`, icon: 'clock', fix: null })
  }
  if (l.status === 'Active') {
    const since = l.priceChangedOn ?? l.dateListed
    const n = since ? isoDays(since, today) : 0
    if (n > 90) out.push({ key: 'stalePrice', text: `No price change in ${n} days`, icon: 'tag', fix: { step: 5, field: 'price' } })
  }
  if (l.status === 'Draft') {
    const n = isoDays(l.createdOn, today)
    if (n > 7) out.push({ key: 'oldDraft', text: `Still a draft after ${n} days`, icon: 'clock', fix: { review: true } })
  }
  if (!l.hasAgreement) out.push({ key: 'noAgreement', text: 'No listing agreement attached yet', icon: 'document', fix: { step: 6, field: 'agreement' } })
  if (l.agreementType === 'Exclusive' && !l.agreementEndsOn)
    out.push({ key: 'exclusiveNoEnd', text: 'Exclusive agreement has no end date', icon: 'calendar', fix: { step: 6, field: 'agreementEndsOn' } })
  if (dups.length) {
    const codes = dups.map((d) => d.code).filter((c): c is string => !!c)
    const text = dups.length > 1 && codes.length < dups.length ? `${dups.length} other listings` : codes.length ? codes.join(', ') : 'another listing'
    out.push({ key: 'duplicate', text: `Same property as ${text}`, icon: 'copy', fix: { step: 2, field: 'details' } })
  }
  return out
}

export type Sash = { text: string; tone: 'bad' | 'warn' | 'ink' | 'plain' | 'good' | 'brand' } | null

/**
 * The card label (04 §7.3), the first that applies: "Needs attention"; the status word when not
 * Active; "Price drop" (lower than the previous price, changed within 30 days); "New" (listed
 * within 7 days).
 */
export function lSash(l: ListingFacts, today: string, attention: readonly Attention[]): Sash {
  if (attention.length) return { text: 'Needs attention', tone: 'bad' }
  if (l.status === 'Reserved') return { text: 'Reserved', tone: 'warn' }
  if (l.status === 'Closed') return { text: l.mode === 'Rent' ? 'Leased' : 'Sold', tone: 'ink' }
  if (l.status === 'Draft') return { text: 'Draft', tone: 'plain' }
  if (l.status === 'Off') return { text: 'Off market', tone: 'plain' }
  if (l.price && l.prevPrice && l.price < l.prevPrice && l.priceChangedOn && isoDays(l.priceChangedOn, today) <= 30) return { text: 'Price drop', tone: 'good' }
  if (l.dateListed && l.dateListed <= today && isoDays(l.dateListed, today) <= 7) return { text: 'New', tone: 'brand' }
  return null
}

export type CompsLine = { text: string; link: 'seeDeal' | 'addPrice' | 'addToComps' | null }

/**
 * The Comps line on a sold sale's Overview (04 §7.4). `liveDeal`: the listing has a live closed
 * deal; `compsCity`: its city is used for comps now. Null for anything that is not a sold sale.
 */
export function compsLine(l: Pick<ListingFacts, 'status' | 'mode' | 'closedPrice' | 'compsDealRemoved'>, o: { liveDeal: boolean; compsCity: boolean; city: string }): CompsLine | null {
  if (l.status !== 'Closed' || l.mode !== 'Sale') return null
  if (o.liveDeal && !o.compsCity) return { text: `Not used for comps while ${o.city} is off. Its closed deal is kept and counts again when the city is turned on.`, link: null }
  if (o.liveDeal) return { text: 'Added to the closed deals.', link: 'seeDeal' }
  if (l.compsDealRemoved) return { text: 'Not in the comps.', link: null }
  if (!l.closedPrice) return { text: 'Not in the comps, because the sold price is not known.', link: 'addPrice' }
  if (!o.compsCity) return { text: `Not in the comps, because ${o.city} is not used for comps yet.`, link: null }
  return { text: 'Not in the comps yet.', link: 'addToComps' }
}
