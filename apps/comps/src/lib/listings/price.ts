/**
 * Listing prices (v2 PRD 04 §2.5 to §2.8, §4): the price check against sold prices, the step 5
 * guide, the commission text, typed amounts and the price picker. Pure.
 */
import type { DealJSON } from '../data'
import { months } from '../filters'
import { peso, pesoShort } from '../format'
import { MIN_DEALS, median, pct } from '../stats'
import { areaWord, type ListingFacts, type Mode } from './core'

// ---------- price check and "% vs sold" (§2.5) ----------

export type PriceCheck = { n: number; med?: number; dev?: number } | null

/** Closed deals that count against a listing: same place and type, last 24 months, not its own sale. */
export function peerDeals(l: Pick<ListingFacts, 'id' | 'placeId'> & { typeId: number }, deals: readonly (DealJSON & { listingId?: number | null })[], today: string): DealJSON[] {
  return deals.filter(
    (d) => d.location.id === l.placeId && d.type.id === l.typeId && months(d.date, today) <= 24 && (l.id === null || d.listingId !== l.id),
  )
}

/**
 * `priceCheck` (§2.5, BR-007): null for a rental, no price, no area, a city not used for comps or
 * a Closed listing. Under 5 peers: the count only. `deals` are the comps pool (comps cities only).
 */
export function priceCheck(
  l: Pick<ListingFacts, 'id' | 'placeId' | 'mode' | 'status' | 'price' | 'area'> & { typeId: number },
  deals: readonly (DealJSON & { listingId?: number | null })[],
  o: { compsCity: boolean; today: string },
): PriceCheck {
  if (l.mode === 'Rent' || !l.price || !(l.area && l.area > 0) || !o.compsCity || l.status === 'Closed') return null
  const pps = peerDeals(l, deals, o.today).map((d) => d.pp)
  if (pps.length < MIN_DEALS) return { n: pps.length }
  const med = median(pps)
  return { n: pps.length, med, dev: ((l.price / l.area - med) / med) * 100 }
}

/** "over 999%" past 999, else the whole percentage (BR-008). */
export const pctWords = (a: number) => (a > 999 ? 'over 999%' : `${Math.round(a)}%`)

/** The card chip (`pcmini`): only with a middle and at least 3% off. */
export function pcMini(pc: PriceCheck, place: string): { text: string; cls: 'up' | 'down'; title: string } | null {
  if (!pc || pc.dev === undefined || Math.abs(pc.dev) < 3) return null
  const up = pc.dev > 0
  const a = Math.abs(pc.dev)
  return { text: `${up ? '▲' : '▼'} ${pctWords(a)} vs sold`, cls: up ? 'up' : 'down', title: `${Math.round(a)}% ${up ? 'above' : 'below'} the middle sold price per sqm in ${place}` }
}

/** The panel chip (`pcchip`). */
export function pcChip(pc: PriceCheck): string | null {
  if (!pc || pc.dev === undefined) return null
  const a = Math.abs(pc.dev)
  if (a < 3) return 'In line with sold prices here'
  return `${pc.dev > 0 ? '▲' : '▼'} ${pctWords(a)} ${pc.dev > 0 ? 'above' : 'below'} sold prices here`
}

// ---------- step 5 price guide (§2.6) ----------

export type GuideLine = { text: string; bold?: string; warn?: boolean }

/** The price guide lines under the price box (§2.6, BR-009); [] when it does not apply. */
export function priceGuide(
  l: Pick<ListingFacts, 'id' | 'placeId' | 'mode' | 'price' | 'area' | 'type'> & { typeId: number; place: string },
  deals: readonly (DealJSON & { listingId?: number | null })[],
  o: { compsCity: boolean; today: string },
): GuideLine[] {
  const out: GuideLine[] = []
  const rent = l.mode === 'Rent'
  if (l.price && l.area) out.push({ text: `${peso(l.price / l.area)} per sqm${rent ? ' a month' : ''}` })
  if (rent || !o.compsCity) return out
  const pps = peerDeals(l, deals, o.today).map((d) => d.pp)
  if (pps.length < MIN_DEALS) return out
  const s = [...pps].sort((a, b) => a - b)
  const med = median(s)
  const lo = pct(s, 0.25)
  const hi = pct(s, 0.75)
  const range = peso(lo) === peso(hi) ? peso(lo) : `${peso(lo)} to ${peso(hi)}`
  out.push({ text: `${pps.length} closed deals of this type in ${l.place} in the last 2 years: middle ${peso(med)} / sqm, range ${range}.` })
  if (!l.area) {
    out.push({ text: `Add the ${areaWord(l.type.form)} area in step 3 to compare your price.` })
    return out
  }
  if (!l.price) return out
  const dev = ((l.price / l.area - med) / med) * 100
  const a = Math.abs(dev)
  if (a < 3) out.push({ text: 'Your price is in line with the middle.' })
  else out.push({ text: `Your price is ${Math.round(a)}% ${dev > 0 ? 'above' : 'below'} the middle.`, bold: `${Math.round(a)}%` })
  if (a > 35) out.push({ text: 'That is far from what sold here. Check the area and the price.', warn: true })
  return out
}

// ---------- commission (§2.7) ----------

const oneDecimal = (n: number) => (Math.round(n * 10) / 10).toFixed(1).replace(/\.0$/, '')
const rateText = (v: number) => String(Math.round(v * 100) / 100)

/** The hint under the commission box (`lfCommHint`); '' when there is nothing to say. */
export function commHint(mode: Mode, type: 'Rate' | 'Fixed' | null, value: number | null, price: number | null): string {
  if (!type || !value || !price) return ''
  if (mode === 'Rent') return type === 'Fixed' ? `That is ${oneDecimal(value / price)} month${value / price === 1 ? '' : 's'} of rent` : ''
  if (type === 'Rate') return `About ${peso((price * value) / 100)} at the asking price`
  return `That is ${((value / price) * 100).toFixed(1)}% of the asking price`
}

/** The panel text (`lCommText`). */
export function commText(mode: Mode, type: 'Rate' | 'Fixed' | null, value: number | null, price: number | null): string {
  if (!type || !value) return ''
  if (type === 'Fixed' || mode === 'Rent') return `${peso(value)} fixed`
  const amount = price ? (price * value) / 100 : 0
  return `${rateText(value)}%${amount >= 1 ? ` (about ${pesoShort(amount)} at the asking price)` : ''}`
}

// ---------- price words (§4) ----------

/** The map pin label (`priceTag`). */
export function priceTag(mode: Mode, p: number | null): string {
  if (!p) return 'No price'
  if (mode === 'Rent') return p >= 1000 ? `₱${String(Math.round(p / 100) / 10).replace(/\.0$/, '')}k/mo` : `₱${p}/mo`
  if (p >= 1e9) return `₱${Math.round(p / 1e8) / 10}B`
  if (p >= 1e6) return `₱${Math.round(p / 1e5) / 10}M`
  if (p >= 1000) return `₱${Math.round(p / 1000)}k`
  return `₱${p}`
}

/** The listing's price text (`lPriceText`). */
export const lPriceText = (mode: Mode, p: number | null) => (!p ? (mode === 'Rent' ? 'No rent yet' : 'No price yet') : mode === 'Rent' ? `${peso(p)} / month` : pesoShort(p))

// ---------- the price picker (§2.8) ----------

const M = 1e6
const K = 1e3
export const SALE_STEPS = [0, 1, 1.5, 2, 2.5, 3, 4, 5, 6, 7, 8, 9, 10, 12, 14, 16, 18, 20, 25, 30, 35, 40, 50, 60, 80, 100, 150, 200, 300, 500, 750, 1000].map((x) => x * M)
export const RENT_STEPS = [0, 5, 10, 15, 20, 25, 30, 40, 50, 60, 80, 100, 150, 200, 300, 500, 750, 1000].map((x) => x * K)

/** `prSteps(mode, highest)`: up to the first step at or above the highest price, never below ₱5M or ₱20,000. */
export function prSteps(mode: Mode, highest: number): number[] {
  const steps = mode === 'Rent' ? RENT_STEPS : SALE_STEPS
  const floor = steps.indexOf(mode === 'Rent' ? 20 * K : 5 * M)
  let i = steps.findIndex((s) => s >= highest)
  if (i < 0) i = steps.length - 1
  return steps.slice(0, Math.max(i, floor) + 1)
}

/** `prShort`: the picker's labels. Whole millions show in full ("₱10M"). */
export function prShort(mode: Mode, n: number): string {
  if (mode === 'Rent') return n >= 1000 ? `₱${String(Math.round(n / 100) / 10).replace(/\.0$/, '')}k` : `₱${n.toLocaleString('en-US')}`
  if (n >= 1e9) return `₱${Math.round(n / 1e7) / 100}B`
  if (n >= 1e6) return `₱${Math.round(n / 1e4) / 100}M`
  if (n >= 1000) return `₱${Math.round(n / 1000)}k`
  return `₱${n}`
}

/** The price button text (`lPriceLabel`). */
export function lPriceLabel(mode: Mode, lo: number | null, hi: number | null): string {
  const mo = mode === 'Rent' ? '/mo' : ''
  if (lo === null && hi === null) return 'Any price'
  if (lo !== null && hi !== null) return `${prShort(mode, lo)} to ${prShort(mode, hi)}${mo}`
  if (lo !== null) return `${prShort(mode, lo)}${mo} and up`
  return `Up to ${prShort(mode, hi!)}${mo}`
}

/** Typed amounts (`parsePeso`): "8M", "8.5m", "25k", "8,000,000"; a bare number under 1,000 is millions (sale) or thousands (rent). NaN when unreadable. */
export function parsePeso(text: string, mode: Mode): number {
  const t = text.toLowerCase().replace(/₱|,|\s|php|pesos|peso/g, '')
  const m = /^(\d+(?:\.\d+)?)(k|m|mil|million)?$/.exec(t)
  if (!m) return NaN
  const n = Number(m[1])
  if (m[2] === 'k') return Math.round(n * K)
  if (m[2]) return Math.round(n * M)
  if (n < 1000) return Math.round(n * (mode === 'Rent' ? K : M))
  return Math.round(n)
}
export const parsePesoHint = (mode: Mode) => (mode === 'Rent' ? 'Use a number like 25k.' : 'Use a number like 8M.')
