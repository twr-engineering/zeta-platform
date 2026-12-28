import { describe, expect, it } from 'vitest'

import { cursorFor, feedKeyHashes, feedQuery, feedSelect, type FeedRow } from '@/lib/feed'
import { listingUrl } from '@/lib/listing'
import { PUBLIC_KEYS, publicListing, type FeedSource } from '@/lib/privacy/publicListing'

// v2 PRD 01 §7.3 and 03 §10: the public listing feed (SEC-012, SEC-013).
const src = (o: Partial<FeedSource> = {}): FeedSource => ({
  code: 'ZTP1042', mode: 'Sale', status: 'Active', place: { name: 'Xavier Estates', kind: 'Subdivision' }, phase: 'Phase 1A', barangay: 'Balulang',
  city: 'Cagayan de Oro City', type: { name: 'Residential lot', form: 'lot', category: 'Residential' }, area: 500, lotArea: null, frontage: 20, beds: null,
  baths: null, parking: null, parkingIncluded: null, storeys: null, floorLevel: null, condition: null, yearBuilt: null, furnishing: null, corner: true,
  ridgeView: true, terrain: 'Flat', title: 'Ridge-view lot', description: 'Nice', videoUrl: null, tourUrl: null, dateListed: '2026-10-01',
  price: 12_500_000, priceHidden: false, lat: 8.489312, lng: 124.662987, webExact: false, webMove: [173, -121], photos: [{ w400: 'a', w1200: 'b', w2000: 'c' }], ...o,
})

describe('publicListing (SEC-012, SEC-013)', () => {
  it('returns exactly the public fields', () => {
    expect(Object.keys(publicListing(src(), listingUrl))).toEqual([...PUBLIC_KEYS])
  })
  it('never carries team-only values, even when the source has them', () => {
    const team = { sellerName: 'Maria Santos', sellerPhone: '+63 917 851 2752', sellerEmail: 'maria@example.com', teamNotes: 'keys with guard', propertyDetails: 'B22 L27', agreementType: 'Exclusive' }
    const out = JSON.stringify(publicListing({ ...src(), ...team } as FeedSource, listingUrl))
    for (const v of Object.values(team)) expect(out).not.toContain(v)
  })
  it('sends no price number when Price upon request is on', () => {
    const out = publicListing(src({ priceHidden: true }), listingUrl)
    expect(out.price).toBeNull()
    expect(out.pricePerSqm).toBeNull()
    const text = JSON.stringify(out)
    expect(text).not.toContain('12500000')
    expect(text).not.toContain('12,500,000')
    expect(text).not.toContain('25000')
  })
  it('sends a circle for an area-only listing (more in website-location.test.ts) and links the public page', () => {
    const out = publicListing(src(), listingUrl)
    expect([out.lat, out.lng, out.locationExact, out.locationRadiusM]).toEqual([8.48822, 124.66456, false, 300])
    expect(out.pricePerSqm).toBe(25000)
    expect(out.publicUrl).toBe('https://zetagroup.ph/r/ZTP1042/')
  })
})

describe('feed query (03 §10)', () => {
  const q = (s: string) => feedQuery(new URLSearchParams(s))
  it('takes the documented keys only', () => {
    expect(q('mode=Sale&sort=price_asc&limit=10')).toMatchObject({ mode: 'Sale', sort: 'price_asc', limit: 10, offset: 0 })
    expect(q('seller=x')).toBeNull()
    expect(q('limit=0')).toBeNull()
    expect(q('limit=51')).toBeNull()
    expect(q('sort=cheapest')).toBeNull()
  })
  it('accepts only the price steps of the chosen mode, and needs the mode', () => {
    expect(q('mode=Sale&minPrice=2000000&maxPrice=8000000')).toMatchObject({ minPrice: 2_000_000, maxPrice: 8_000_000 })
    expect(q('minPrice=2000000')).toBeNull()
    expect(q('mode=Sale&maxPrice=12500001')).toBeNull()
    expect(q('mode=Rent&maxPrice=25000')).toMatchObject({ maxPrice: 25_000 })
  })
  it('reads its own cursor and refuses others', () => {
    expect(q(`cursor=${cursorFor(24)}`)?.offset).toBe(24)
    expect(q('cursor=abc')).toBeNull()
  })
  it('puts Price upon request last in price sorts, in newest order', () => {
    const r = (id: number, price: number | null, hidden = false, d = '2026-10-01'): FeedRow => ({ id, mode: 'Sale', type: 'Residential lot', city: 'C', place: 'P', price, priceHidden: hidden, dateListed: d })
    const rows = [r(1, 9e6), r(2, 1e6, true, '2026-11-01'), r(3, 5e6), r(4, 3e6, true, '2026-10-15')]
    const base = feedQuery(new URLSearchParams('sort=price_asc'))!
    expect(feedSelect(rows, base).map((x) => x.id)).toEqual([3, 1, 2, 4])
    // A hidden price still matches the band by its real price, without ever being shown.
    expect(feedSelect(rows, { ...base, mode: 'Sale', maxPrice: 2e6 }).map((x) => x.id)).toEqual([2])
  })
  it('keeps only well-formed key hashes', () => {
    expect(feedKeyHashes(`${'a'.repeat(64)}, nope ,${'B'.repeat(64)}`)).toEqual(['a'.repeat(64), 'b'.repeat(64)])
  })
})
