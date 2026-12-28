import { describe, expect, it } from 'vitest'

import { listingUrl } from '@/lib/listing'
import { leakIn, leakOf } from '@/lib/listings/leaks'
import { titleIdea, type TitleFacts } from '@/lib/listings/titleIdea'
import { WEB_RADIUS_M, exampleMove, webCenter } from '@/lib/listings/website'
import { PUBLIC_KEYS, publicListing, type FeedSource } from '@/lib/privacy/publicListing'
import { metres } from '@/lib/stats'

// Issue #120 part A1 and A2: what the website shows of a listing's location, and words that give it away.
const PIN = { lat: 8.489312, lng: 124.662987 }

const src = (o: Partial<FeedSource> = {}): FeedSource => ({
  code: 'ZTP1042', mode: 'Sale', status: 'Active', place: { name: 'Xavier Estates', kind: 'Subdivision' }, phase: null, barangay: 'Balulang',
  city: 'Cagayan de Oro City', type: { name: 'Residential lot', form: 'lot', category: 'Residential' }, area: 500, lotArea: null, frontage: 20, beds: null,
  baths: null, parking: null, parkingIncluded: null, storeys: null, floorLevel: null, condition: null, yearBuilt: null, furnishing: null, corner: true,
  ridgeView: true, terrain: 'Flat', title: 'Ridge-view lot', description: 'Nice', videoUrl: null, tourUrl: null, dateListed: '2026-10-01',
  price: 12_500_000, priceHidden: false, ...PIN, webExact: false, webMove: [173, -121], photos: [], ...o,
})

describe('the circle on the website', () => {
  it('sends the moved center with a 300 m radius, never the pin or the move', () => {
    const out = publicListing(src(), listingUrl)
    expect([out.locationExact, out.locationRadiusM]).toEqual([false, 300])
    expect(out.lat).toBe(8.48822)
    expect(out.lng).toBe(124.66456)
    const text = JSON.stringify(out)
    for (const secret of ['8.4893', '124.6629', '124.663', '173', '121', 'webMove', 'webExact']) expect(text).not.toContain(secret)
    expect(Object.keys(out)).toEqual([...PUBLIC_KEYS])
  })
  it('keeps the property inside the circle and off its center', () => {
    for (let i = 0; i < 500; i++) {
      const d = metres(PIN, webCenter(PIN, exampleMove()))
      expect(d).toBeGreaterThan(100)
      expect(d).toBeLessThan(WEB_RADIUS_M - 50)
    }
  })
  it('sends the pin with 5 decimals for the exact spot', () => {
    const out = publicListing(src({ webExact: true }), listingUrl)
    expect([out.lat, out.lng, out.locationExact, out.locationRadiusM]).toEqual([8.48931, 124.66299, true, null])
  })
  it('sends no location without a pin, whatever the setting', () => {
    for (const webExact of [true, false]) {
      const out = publicListing(src({ lat: null, lng: null, webExact }), listingUrl)
      expect([out.lat, out.lng, out.locationExact, out.locationRadiusM]).toEqual([null, null, false, null])
    }
  })
  it('sends no location when the saved move is missing, instead of the pin', () => {
    const out = publicListing(src({ webMove: null }), listingUrl)
    expect([out.lat, out.lng, out.locationExact, out.locationRadiusM]).toEqual([null, null, false, null])
  })
})

describe('words that may give away the exact location', () => {
  it.each([
    ['Corner lot, Blk 12 Lot 3', 'Blk 12 Lot 3'],
    ['House at Block 5, Lot 6 near the gate', 'Block 5, Lot 6'],
    ['Lot 7 - 300 sqm', 'Lot 7'],
    ['Nice B5 L6 in Xavier', 'B5 L6'],
    ['Condo Unit 1203 with a view', 'Unit 1203'],
    ['See it at 15-A Mango Street today', '15-A Mango Street'],
    ['House No. 24 beside the park', 'House No. 24'],
    ['Beside No. 15 Mango Street', 'No. 15 Mango Street'],
    ['At 15 Capistrano-Yacapin Street', '15 Capistrano-Yacapin Street'],
    ['At 12 Sta. Cruz Road', '12 Sta. Cruz Road'],
    ['Lots 7 & 8, Block 2', 'Lots 7 & 8, Block 2'],
    ['Lot 6, Blk 5', 'Lot 6, Blk 5'],
    ['Blk. 12-A Lot #3', 'Blk. 12-A Lot #3'],
    ['Unit B-12 on a high floor', 'Unit B-12'],
    ['Room 402', 'Room 402'],
  ])('%s', (text, words) => expect(leakIn(text, null)).toBe(words))

  it.each([
    'House and lot 3 bedrooms, lot 300 sqm',
    'Lot 250-300 sqm',
    '10 Meter Wide Road in front',
    '5 Minutes Drive to the mall',
    'Block away from the school',
    '2 units available',
    'Lot 1,200 sqm',
    'Lot 10 x 20 m',
    'lot 300m near the road',
    'House and lot, 2-storey',
    'Unit 24-30 sqm',
    'Purok 2 Mango Street',
    'Corner lot 2 streets away',
    'Rich in Vitamin B12',
    '',
  ])('leaves alone: %s', (text) => expect(leakIn(text, null)).toBe(''))

  it('finds the block and lot, unit or address typed in step 2, word for word', () => {
    expect(leakIn('On Tiano corner Velez, very central', 'Tiano corner Velez')).toBe('Tiano corner Velez')
    expect(leakIn('Central lot', 'Tiano corner Velez')).toBe('')
  })
  it('says nothing for the exact spot, except a condo unit; nothing for sold or off-market listings', () => {
    const base = { text: 'Unit 1203, great view', details: null, webExact: true, status: 'Active' as const }
    expect(leakOf({ ...base, form: 'house' })).toBe('')
    expect(leakOf({ ...base, form: 'condo' })).toBe('Unit 1203')
    expect(leakOf({ ...base, form: 'condo', status: 'Closed' })).toBe('')
    expect(leakOf({ ...base, form: 'condo', status: 'Off' })).toBe('')
    expect(leakOf({ ...base, form: 'house', webExact: false, status: null })).toBe('Unit 1203')
  })
})

describe('the suggested title', () => {
  const t = (o: Partial<TitleFacts> = {}) =>
    titleIdea({
      mode: 'Sale', type: { name: 'Residential lot', form: 'lot', category: 'Residential' }, place: 'Xavier Estates', kind: 'Subdivision', barangay: null,
      city: 'Cagayan de Oro City', phase: null, beds: null, area: null, corner: false, ridgeView: false, furnishing: null, ...o,
    })
  const house = { name: 'House and lot', form: 'house', category: 'Residential' } as const
  const condo = { name: 'Condo unit', form: 'condo', category: 'Residential' } as const
  it('needs a type and a place, and a barangay for an area outside subdivisions', () => {
    expect(t({ type: null })).toBe('')
    expect(t({ place: null })).toBe('')
    expect(t({ kind: 'Zone', place: 'Uptown main road' })).toBe('')
    expect(t({ kind: 'Zone', place: 'Uptown main road', barangay: 'Lumbia' })).toBe('Residential lot for sale in Lumbia, Cagayan de Oro')
  })
  it('follows one pattern for lots, houses and condos', () => {
    expect(t({ area: 1200 })).toBe('1,200 sqm residential lot for sale in Xavier Estates')
    expect(t({ ridgeView: true, corner: true, area: 300, phase: 'Phase 1A' })).toBe('Ridge-view corner residential lot for sale in Xavier Estates Phase 1A')
    expect(t({ type: house, beds: 3, mode: 'Rent', furnishing: 'Furnished' })).toBe('Furnished 3-bedroom house and lot for rent in Xavier Estates')
    expect(t({ type: house, beds: 5 })).toBe('5+ bedroom house and lot for sale in Xavier Estates')
    expect(t({ type: house, beds: 7 })).toBe('7-bedroom house and lot for sale in Xavier Estates')
    expect(t({ type: condo, beds: 0, phase: 'Tower 1', place: 'Centrio' })).toBe('Studio condo unit for sale in Centrio')
  })
  it('drops the phase, then the extra words, to stay within 80 letters', () => {
    const long = 'The Residences at Upper Balulang Heights'
    expect(t({ place: long, phase: 'Phase 1A' })).toBe(`Residential lot for sale in ${long} Phase 1A`)
    expect(t({ place: long, phase: 'Phase 1 Extension', corner: true })).toBe(`Corner residential lot for sale in ${long}`)
    expect(t({ place: long, corner: true, ridgeView: true })).toBe(`Residential lot for sale in ${long}`)
    expect(t({ place: 'x'.repeat(80) })).toBe('')
  })
})
