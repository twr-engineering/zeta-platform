/**
 * The public listing feed's query rules (v2 PRD 03 §10): which query keys it takes, the price
 * filter on the website's own steps only (so a Price upon request listing never reveals more than
 * the band between two steps), the sorts (Price upon request last in price sorts) and the cursor.
 * Pure.
 */
import { RENT_STEPS, SALE_STEPS } from './listings/price'

export type FeedQuery = {
  mode: 'Sale' | 'Rent' | null
  type: string | null
  city: string | null
  place: string | null
  minPrice: number | null
  maxPrice: number | null
  sort: 'newest' | 'price_asc' | 'price_desc'
  offset: number
  limit: number
}

const KEYS = new Set(['mode', 'type', 'city', 'place', 'minPrice', 'maxPrice', 'sort', 'cursor', 'limit'])

/** The query, or null for 400 `bad_request`. */
export function feedQuery(p: URLSearchParams): FeedQuery | null {
  for (const k of p.keys()) if (!KEYS.has(k)) return null
  const mode = p.get('mode')
  if (mode !== null && mode !== 'Sale' && mode !== 'Rent') return null
  const steps = mode === 'Rent' ? RENT_STEPS : SALE_STEPS
  const price = (k: 'minPrice' | 'maxPrice'): number | null | undefined => {
    const v = p.get(k)
    if (v === null) return null
    if (!mode || !/^\d+$/.test(v) || !steps.includes(Number(v))) return undefined
    return Number(v)
  }
  const minPrice = price('minPrice')
  const maxPrice = price('maxPrice')
  if (minPrice === undefined || maxPrice === undefined) return null
  const sort = (p.get('sort') ?? 'newest') as FeedQuery['sort']
  if (!['newest', 'price_asc', 'price_desc'].includes(sort)) return null
  const limitText = p.get('limit')
  const limit = limitText === null ? 24 : /^\d+$/.test(limitText) ? Number(limitText) : NaN
  if (!(limit >= 1 && limit <= 50)) return null
  const cursor = p.get('cursor')
  let offset = 0
  if (cursor !== null) {
    const n = Number(Buffer.from(cursor, 'base64url').toString('utf8').replace(/^o:/, ''))
    if (!Number.isInteger(n) || n < 0 || !/^o:\d+$/.test(Buffer.from(cursor, 'base64url').toString('utf8'))) return null
    offset = n
  }
  const text = (k: string) => {
    const v = p.get(k)
    return v === null || v.trim() === '' ? null : v.trim().slice(0, 120)
  }
  return { mode, type: text('type'), city: text('city'), place: text('place'), minPrice, maxPrice, sort, offset, limit }
}

export const cursorFor = (offset: number) => Buffer.from(`o:${offset}`, 'utf8').toString('base64url')

export type FeedRow = { mode: 'Sale' | 'Rent'; type: string; city: string; place: string; price: number | null; priceHidden: boolean; dateListed: string | null; id: number }

const eq = (a: string, b: string) => a.localeCompare(b, 'en', { sensitivity: 'base' }) === 0

/** Filter and sort (03 §10). A Price upon request listing matches a price filter by its real price. */
export function feedSelect<T extends FeedRow>(rows: readonly T[], q: FeedQuery): T[] {
  const out = rows.filter(
    (r) =>
      (!q.mode || r.mode === q.mode) &&
      (!q.type || eq(r.type, q.type)) &&
      (!q.city || eq(r.city, q.city)) &&
      (!q.place || eq(r.place, q.place)) &&
      (q.minPrice === null || (r.price !== null && r.price >= q.minPrice)) &&
      (q.maxPrice === null || (r.price !== null && r.price <= q.maxPrice)),
  )
  const newest = (a: T, b: T) => ((a.dateListed ?? '') === (b.dateListed ?? '') ? b.id - a.id : (a.dateListed ?? '') < (b.dateListed ?? '') ? 1 : -1)
  if (q.sort === 'newest') return out.sort(newest)
  const dir = q.sort === 'price_asc' ? 1 : -1
  return out.sort((a, b) => {
    // Price upon request (and no price) last, in newest order, so the position never tells the price.
    const ha = a.priceHidden || a.price === null
    const hb = b.priceHidden || b.price === null
    if (ha || hb) return ha && hb ? newest(a, b) : ha ? 1 : -1
    return a.price === b.price ? newest(a, b) : (a.price! - b.price!) * dir
  })
}

/** Feed keys are random strings; the app keeps their SHA-256 hashes (hex) in PUBLIC_FEED_KEYS, comma separated. */
export const feedKeyHashes = (env: string | undefined) => (env ?? '').split(',').map((s) => s.trim().toLowerCase()).filter((s) => /^[0-9a-f]{64}$/.test(s))
