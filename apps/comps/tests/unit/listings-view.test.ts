import { describe, expect, it } from 'vitest'

import type { CityJSON, LocationJSON } from '@/lib/data'
import type { ListingJSON } from '@/lib/data-listings'
import { visibleDefs } from '@/lib/filters'
import {
  DEFAULT_LBAR,
  buildRows,
  cardName,
  draftNeeds,
  emptyState,
  historyLines,
  lBadge,
  lFacts,
  listSub,
  mediaLink,
  overviewRows,
  panelPrice,
  passesBar,
  placeLine,
  priceBins,
  priceIn,
  roomFacts,
  sizeFacts,
  sortRows,
  tabCounts,
  type LBar,
} from '@/lib/listings/view'
import { prSteps } from '@/lib/listings'

import { FIXTURE_TYPES } from './fixture-deals'

// v2 PRD 06a (Listings screen), 04 §2.8, §14, §15. Today is 28 Nov 2026.
const TODAY = '2026-11-28'
const tid = (name: string) => FIXTURE_TYPES.find((t) => t.name === name)!.id
const LOTT = tid('Residential lot')
const HOUSE = tid('House and lot')
const CONDO = tid('Condo unit')

const CITY: CityJSON = {
  id: 1, name: 'Cagayan de Oro City', province: 'Misamis Oriental', region: 'Northern Mindanao', inForms: true, usedForComps: true, retired: false, sortOrder: 1, version: 1,
  barangays: [{ id: 7, name: 'Lumbia' }, { id: 8, name: 'Balulang' }],
}
const place = (id: number, name: string, kind: 'Subdivision' | 'Zone' = 'Subdivision'): LocationJSON => ({
  id, name, kind, cityId: 1, barangayId: kind === 'Zone' ? null : 7, lat: 8.45, lng: 124.6, hidden: false, sortOrder: id, version: 1,
  phases: [{ id: 50, name: 'Phase 2', removed: false }], dealCount: 0, listingCount: 0, binCount: 0,
})
const LOCS = [place(10, 'Xavier Estates'), place(11, 'Pueblo de Oro'), place(12, 'Uptown road', 'Zone')]

let nextId = 1
const L = (o: Partial<ListingJSON> = {}): ListingJSON =>
  ({
    id: nextId++, version: 1, code: 'ZTP1001', mode: 'Sale', status: 'Active', placeId: 10, barangayId: null, phaseId: null, typeId: LOTT,
    propertyDetails: 'B5 L6', propertyKey: 'b5l6', lat: 8.48, lng: 124.66, area: 300, lotArea: null, frontage: null, corner: false, ridgeView: false,
    terrain: null, beds: null, baths: null, parking: null, parkingIncluded: null, storeys: null, floorLevel: null, condition: null, yearBuilt: null,
    furnishing: null, title: 'Ridge-view lot', description: null, videoUrl: null, tourUrl: null, price: 9_000_000, priceHidden: false, prevPrice: null,
    priceChangedOn: null, dateListed: '2026-11-01', dateListedByHand: false, createdOn: '2026-11-01', reservedOn: null, closedPrice: null, closedOn: null,
    paymentMode: null, priceProof: null, offReason: null, offOn: null, offNote: null, marketPeriods: [{ startedOn: '2026-11-01', endedOn: null, endReason: null }],
    liveDealId: null, compsDealRemoved: false, webExact: false, imported: false, agreementType: 'Non-exclusive', agreementSignedOn: null, agreementEndsOn: null, commissionType: null, commissionValue: null,
    sellerName: null, sellerPhone: null, sellerPhoneCountry: null, sellerEmail: null, sellerSocial: null, teamNotes: null, photoCount: 3, coverPhoto: null,
    documentSlots: { agreement: 1, title: 0, taxdec: 0, plan: 0, other: 0 }, createdAt: '', createdBy: null, updatedAt: '', updatedBy: null, ...o,
  }) as ListingJSON

const rows = (ls: ListingJSON[]) => buildRows(ls, { types: FIXTURE_TYPES, locations: LOCS, cities: [CITY], today: TODAY })
const bar = (o: Partial<LBar> = {}): LBar => ({ ...DEFAULT_LBAR, ...o })
const shown = (ls: ListingJSON[], b: LBar, q = '') => rows(ls).filter((r) => passesBar(r, b, FIXTURE_TYPES, q))

describe('tabs and counts (LST-002, LST-003)', () => {
  it('counts every tab with the bar applied and the tab left out', () => {
    const ls = [
      L({ code: 'A1' }),
      L({ code: 'A2' }),
      L({ code: 'A3', typeId: HOUSE, area: 120, lotArea: 200 }),
      L({ code: 'R1', status: 'Reserved', reservedOn: '2026-11-20', typeId: HOUSE, area: 100 }),
    ]
    const c = tabCounts(rows(ls), bar({ type: `id:${LOTT}` }), FIXTURE_TYPES, '')
    expect(c.active).toBe(2)
    expect(c.reserved).toBe(0)
    expect(c.all).toBe(2)
  })
  it('puts an agreement ending in 10 days in Needs attention', () => {
    const c = tabCounts(rows([L({ agreementEndsOn: '2026-12-08' }), L({ code: 'X2', propertyKey: 'b1l1' })]), DEFAULT_LBAR, FIXTURE_TYPES, '')
    expect(c.attention).toBe(1)
  })
})

describe('search (LST-010 to LST-014)', () => {
  const ls = [
    L({ code: 'ZTP1042', propertyDetails: 'B5 L6', propertyKey: 'b5l6' }),
    L({ code: 'ZTP1099', placeId: 11, propertyDetails: 'Blk 9 Lot 2', propertyKey: 'b9l2' }),
    L({ code: 'ZTP2001', placeId: 10, propertyDetails: 'Blk 1 Lot 1', propertyKey: 'b1l1', sellerPhone: '+63 917 851 2752' }),
  ]
  it('finds block and lot typed any way', () => expect(shown(ls, bar(), 'blk 5 lot 6').map((r) => r.l.code)).toEqual(['ZTP1042']))
  it('needs every word to match', () => expect(shown(ls, bar(), 'xavier ztp10').map((r) => r.l.code)).toEqual(['ZTP1042']))
  it('finds "cdo"', () => expect(shown(ls, bar(), 'cdo')).toHaveLength(3))
  it('does not search phone numbers', () => expect(shown(ls, bar(), '9178512752')).toHaveLength(0))
  it('reads symbols as plain text', () => expect(() => shown(ls, bar(), '( [ \\ *')).not.toThrow())
})

describe('price filter (LST-020, LST-021, LST-031)', () => {
  it('keeps 2M to 8M inclusive', () => {
    const ls = [1_900_000, 2_000_000, 8_000_000, 8_100_000].map((price, i) => L({ code: `P${i}`, price, propertyKey: `k${i}` }))
    expect(shown(ls, bar({ mode: 'Sale', lo: 2_000_000, hi: 8_000_000 })).map((r) => r.l.price)).toEqual([2_000_000, 8_000_000])
  })
  it('no maximum keeps a ₱1.2B listing', () => expect(priceIn(1_200_000_000, 100_000_000, null)).toBe(true))
  it('a listing with no price never matches a set price', () => expect(priceIn(null, null, 5_000_000)).toBe(false))
  it('matches Price upon request listings on their real price', () => {
    expect(shown([L({ priceHidden: true, price: 5_000_000 })], bar({ mode: 'Sale', lo: 4_000_000, hi: 6_000_000 }))).toHaveLength(1)
  })
  it('bins prices one bar per step gap', () => {
    const steps = prSteps('Sale', 9_000_000)
    const bins = priceBins([1_200_000, 1_300_000, 9_000_000], steps)
    expect(bins).toHaveLength(steps.length - 1)
    expect(bins[1]).toBe(100)
    expect(bins.filter((h) => h > 0)).toHaveLength(2)
  })
})

describe('Filters sheet for listings (LST-030 to LST-032, 04 §14)', () => {
  it('shows Agreement type, Price on the website and Listed, but not Mode of payment', () => {
    const labels = visibleDefs(null, 'listings').map((d) => d.label)
    expect(labels).toEqual(expect.arrayContaining(['Agreement type', 'Price on the website', 'Listed']))
    expect(labels).not.toContain('Mode of payment')
    expect(visibleDefs(null, 'deals').map((d) => d.label)).not.toContain('Listed')
  })
  it('"Listed: 90+ days" finds published listings dated more than 90 days ago only', () => {
    const ls = [
      L({ code: 'OLD', dateListed: '2026-08-29', propertyKey: 'a' }),
      L({ code: 'EDGE', dateListed: '2026-08-30', propertyKey: 'b' }),
      L({ code: 'DRAFT', status: 'Draft', dateListed: null, createdOn: '2026-01-01', propertyKey: 'c' }),
    ]
    expect(shown(ls, bar({ fx: { recent: 'old' } })).map((r) => r.l.code)).toEqual(['OLD'])
  })
  it('"Price upon request" needs a price', () => {
    const ls = [L({ code: 'Y', priceHidden: true, price: 5_000_000, propertyKey: 'a' }), L({ code: 'N', priceHidden: true, price: null, propertyKey: 'b' })]
    expect(shown(ls, bar({ fx: { pur: 'hidden' } })).map((r) => r.l.code)).toEqual(['Y'])
  })
  it('the badge counts only filters that fit the type', () => {
    expect(lBadge(bar({ type: `id:${LOTT}`, fx: { front: 'a', ag: 'Exclusive' } }), FIXTURE_TYPES)).toBe(2)
    expect(lBadge(bar({ type: `id:${CONDO}`, fx: { front: 'a', ag: 'Exclusive' } }), FIXTURE_TYPES)).toBe(1)
  })
})

describe('sorting (LST-044, 04 §15)', () => {
  it('puts sales before rentals by price, no price last', () => {
    const ls = [
      L({ code: 'R', mode: 'Rent', price: 50_000, propertyKey: 'a' }),
      L({ code: 'S1', price: 5_000_000, propertyKey: 'b' }),
      L({ code: 'N', price: null, propertyKey: 'c' }),
      L({ code: 'S2', price: 9_000_000, propertyKey: 'd' }),
    ]
    expect(sortRows(rows(ls), 'priceHi').map((r) => r.l.code)).toEqual(['S2', 'S1', 'R', 'N'])
    expect(sortRows(rows(ls), 'priceLo').map((r) => r.l.code)).toEqual(['S1', 'S2', 'R', 'N'])
  })
  it('sorts newest listed first, drafts by created day', () => {
    const ls = [L({ code: 'A', dateListed: '2026-10-01', propertyKey: 'a' }), L({ code: 'D', status: 'Draft', dateListed: null, createdOn: '2026-11-20', propertyKey: 'b' })]
    expect(sortRows(rows(ls), 'newest').map((r) => r.l.code)).toEqual(['D', 'A'])
    expect(sortRows(rows(ls), 'oldest').map((r) => r.l.code)).toEqual(['A', 'D'])
  })
  it('agreement ends soonest, missing last', () => {
    const ls = [L({ code: 'X', agreementEndsOn: null, propertyKey: 'a' }), L({ code: 'Y', agreementEndsOn: '2027-03-01', propertyKey: 'b' }), L({ code: 'Z', agreementEndsOn: '2027-01-01', propertyKey: 'c' })]
    expect(sortRows(rows(ls), 'agreement').map((r) => r.l.code)).toEqual(['Z', 'Y', 'X'])
  })
})

describe('cards (06a §5)', () => {
  it('builds the rooms, sizes and place lines', () => {
    expect(roomFacts({ beds: 3, baths: 2, parking: 1 })).toBe('3 BR · 2 BA · 1 parking')
    expect(roomFacts({ beds: 0, baths: 6, parking: 4 })).toBe('Studio · 5+ BA · 3+ parking')
    expect(sizeFacts({ area: 580, lotArea: null }, { form: 'lot', category: 'Residential' })).toBe('580 sqm lot')
    expect(sizeFacts({ area: 90, lotArea: 120 }, { form: 'house', category: 'Residential' })).toBe('120 sqm lot · 90 sqm floor')
    const [r] = rows([L({ phaseId: 50 })])
    expect(placeLine(r)).toBe('Xavier Estates Phase 2 · B5 L6')
  })
  it('names the card for screen readers', () => {
    const [r] = rows([L({ code: 'ZTP1042', priceHidden: true, price: 12_000_000 })])
    expect(cardName(r, '₱12M')).toBe('ZTP1042, Xavier Estates · B5 L6, Active, ₱12M, shown on the website as Price upon request')
  })
  it('shows "New" within 7 days and "Price drop" within 30', () => {
    expect(rows([L({ dateListed: '2026-11-21', marketPeriods: [{ startedOn: '2026-11-21', endedOn: null, endReason: null }] })])[0].sash?.text).toBe('New')
    expect(rows([L({ dateListed: '2026-11-20', propertyKey: 'x' })])[0].sash).toBeNull()
    expect(rows([L({ price: 8_500_000, prevPrice: 9_000_000, priceChangedOn: '2026-11-18', propertyKey: 'y' })])[0].sash?.text).toBe('Price drop')
  })
})

describe('list head and empty states (06a §5.1, §5.2)', () => {
  const unf = { active: 0, reserved: 2, drafts: 1, attention: 0, closed: 0, off: 0, all: 3 }
  it('reads the sub-line per tab', () => {
    expect(listSub('active')).toBe('Showing active.')
    expect(listSub('attention')).toBe('Listings with something to fix or follow up.')
    expect(listSub('all')).toBe('Every status.')
  })
  it('no listings at all', () => expect(emptyState('active', { total: 0, filtered: false, query: '', unfiltered: unf }).title).toBe('No listings yet'))
  it('an empty tab points to the first tab with listings', () => {
    const e = emptyState('active', { total: 3, filtered: false, query: '', unfiltered: unf })
    expect(e).toEqual({ title: 'No active listings', line: 'Published listings show here.', button: { text: 'See the 2 reserved listings', tab: 'reserved' } })
  })
  it('filters on, nothing matches', () => {
    expect(emptyState('active', { total: 3, filtered: true, query: 'zzz', unfiltered: unf }).line).toBe('No active listings match these filters and “zzz”.')
  })
})

describe('panel (06a §7)', () => {
  it('leaves out empty Overview rows and counts days off the market (LST-065, LST-066)', () => {
    const [r] = rows([
      L({
        status: 'Closed', closedPrice: 9_000_000, closedOn: '2026-11-10', dateListed: '2026-10-01',
        marketPeriods: [
          { startedOn: '2026-10-01', endedOn: '2026-10-15', endReason: 'off_market' },
          { startedOn: '2026-10-27', endedOn: '2026-11-10', endReason: 'sold' },
        ],
      }),
    ])
    const ov = overviewRows(r, TODAY)
    expect(ov.find((x) => x.label === 'Frontage')).toBeUndefined()
    expect(ov.find((x) => x.label === 'Days to sell')?.value).toBe('28')
    expect(ov.find((x) => x.label === 'Days off the market, not counted')?.value).toBe('12')
    expect(ov.find((x) => x.label === 'Sold price')?.value).toBe('₱9,000,000')
    expect(ov.find((x) => x.label === 'Barangay')?.value).toBe('Lumbia')
  })
  it('says what the website shows of the location, after the city, while a listing is or will be there (issue #120)', () => {
    const row = (o: Partial<ListingJSON>) => overviewRows(rows([L(o)])[0], TODAY).find((x) => x.label === 'Website location')
    expect(row({})).toEqual({ label: 'Website location', value: 'Area only', tip: 'webarea' })
    expect(row({ webExact: true })).toEqual({ label: 'Website location', value: 'Exact spot', tip: 'webspot' })
    expect(row({ lat: null, lng: null })).toBeUndefined()
    expect(row({ status: 'Off', offOn: '2026-11-20' })).toBeUndefined()
    const labels = overviewRows(rows([L()])[0], TODAY).map((x) => x.label)
    expect(labels[labels.indexOf('City') + 1]).toBe('Website location')
  })
  it('a draft lists what publishing needs; any other status nothing (issue #120)', () => {
    const o = { typeId: CONDO, propertyDetails: null, price: null }
    expect(draftNeeds(rows([L({ ...o, status: 'Draft' })])[0]).map((n) => [n.label, n.verb])).toEqual([['Unit number', 'Add'], ['Asking price', 'Add']])
    expect(draftNeeds(rows([L(o)])[0])).toEqual([])
  })
  it('price block and facts', () => {
    expect(panelPrice({ mode: 'Sale', price: 9_000_000, area: 300 })).toEqual({ main: '₱9,000,000', small: '₱30,000 / sqm', empty: false })
    expect(panelPrice({ mode: 'Rent', price: 35_000, area: 80 }).small).toBe('a month')
    expect(panelPrice({ mode: 'Rent', price: null, area: 80 }).main).toBe('No rent yet')
    const [r] = rows([L({ frontage: 20 })])
    expect(lFacts(r)).toBe('300 sqm lot · 20 m frontage')
  })
  it('only http(s) media links become buttons', () => {
    expect(mediaLink('javascript:alert(1)', 'video')).toBeNull()
    expect(mediaLink('https://youtu.be/abc', 'video')?.text).toBe('YouTube video')
    expect(mediaLink('https://example.com/t', 'tour')?.text).toBe('360 tour')
  })
  it('History newest first, or "Listed at" for old data', () => {
    expect(historyLines({ dateListed: '2026-10-01', price: 35_000, mode: 'Rent' }, [])).toEqual([{ key: 'listed', date: '1 Oct 2026', text: 'Listed at ₱35,000 a month' }])
    const h = historyLines({ dateListed: null, price: null, mode: 'Sale' }, [
      { id: 1, enteredOn: '2026-10-01', text: 'Published' },
      { id: 2, enteredOn: '2026-11-01', text: 'Marked reserved' },
    ])
    expect(h.map((x) => x.text)).toEqual(['Marked reserved', 'Published'])
  })
})
