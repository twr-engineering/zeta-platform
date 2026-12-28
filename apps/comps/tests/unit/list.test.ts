import { describe, expect, it } from 'vitest'

import { askingChip, askingGap, bedsLabel, dealListing, dealTitle, detailsName, factsLine, noPhotoCaption, panelSections, parkLabel } from '@/lib/details'
import {
  DEFAULT_BAR,
  FDEFS,
  keepFitting,
  clampRange,
  confReason,
  confidence,
  filtered,
  filtersOn,
  months,
  periodCutoff,
  rangeInfo,
  rangeText,
  searched,
  sortList,
  typeInfoOf,
  visibleDefs,
} from '@/lib/filters'
import { linkLabel, listingHref } from '@/lib/listing'
import { peso } from '@/lib/format'

import { FIXTURE_TYPES, fixtureDeals } from './fixture-deals'

const DEALS = fixtureDeals()
const TODAY = '2026-11-04'
const byRef = (r: string) => DEALS.find((d) => d.ref === r)!
const typeKey = (name: string) => `id:${FIXTURE_TYPES.find((t) => t.name === name)!.id}`

describe('linkLabel (§8.8, §17.4)', () => {
  it.each([
    ['https://zetagroup.ph/r/ztp815/', 'Zeta ZTP815'],
    ['https://www.zetagroup.ph/about', 'Zeta website'],
    ['https://www.facebook.com/marketplace/item/123', 'Facebook Marketplace'],
    ['https://www.facebook.com/watch/?v=1', 'Facebook video'],
    ['https://fb.watch/abc', 'Facebook video'],
    ['https://m.facebook.com/story.php?id=1', 'Facebook post'],
    ['https://fb.me/x', 'Facebook post'],
    ['https://www.lamudi.com.ph/x', 'Lamudi listing'],
    ['https://www.carousell.ph/p/1', 'Carousell listing'],
    ['https://www.property24.com.ph/x', 'Property24 listing'],
    ['https://www.dotproperty.com.ph/x', 'Dot Property listing'],
    ['https://youtu.be/x', 'YouTube video'],
    ['https://www.tiktok.com/@a/video/1', 'TikTok video'],
    ['https://www.instagram.com/p/x', 'Instagram post'],
    ['https://www.myproperty.ph/', 'myproperty.ph'],
    ['not a link', 'Open link'],
  ])('%s → %s', (href, label) => expect(linkLabel(href)).toBe(label))
  it('a code alone links to its Zeta page', () => expect(listingHref({ code: 'ZTP815', link: null })).toBe('https://zetagroup.ph/r/ZTP815/'))
})

describe('labels (§17.4)', () => {
  it('bedsLabel and parkLabel', () => {
    expect([0, 2, 5].map(bedsLabel)).toEqual(['Studio', '2 BR', '5+ BR'])
    expect([parkLabel(0, null), parkLabel(1, 'Included'), parkLabel(3, 'Separate'), parkLabel(2, null)]).toEqual(['None', '1, included in the price', '3 or more, sold separately', '2'])
  })
  it('asking gap (CD-014)', () => {
    expect(askingGap(10_000_000, 9_500_000)).toEqual({ kind: 'below', pct: '5.0' })
    expect(askingGap(10_000_000, 10_500_000)).toEqual({ kind: 'above', pct: '5.0' })
    expect(askingGap(10_000_000, 10_000_000)).toEqual({ kind: 'at' })
  })
  it('asking chip copy (v2 CD-030)', () => {
    expect(askingChip(10_000_000, 10_500_000)).toEqual({ kind: 'above', text: '▲ Sold 5.0% above asking' })
    expect(askingChip(10_000_000, 9_770_000)).toEqual({ kind: 'below', text: '▼ Sold 2.3% below asking' })
    expect(askingChip(10_000_000, 10_004_000)).toEqual({ kind: 'at', text: 'Sold at the asking price' })
  })
})

describe('confidence (§8.3, §17.4)', () => {
  const r = (a: number, n: number) => Array.from({ length: n }, (_, i) => a + i)
  it('levels and spreads', () => {
    expect(confidence([1, 2, 3, 4])).toBeNull()
    const hi = confidence(r(100, 10))!
    expect(hi.lvl).toBe('High')
    expect(hi.spread).toBeCloseTo(0.0431, 4)
    expect(confidence(r(100, 9))!.lvl).toBe('Medium')
    const md = confidence([100, 110, 120, 125, 130, 140, 150])!
    expect([md.lvl, md.spread]).toEqual(['Medium', 0.16])
    const lo = confidence([10, 20, 30, 40, 50])!
    expect(lo.lvl).toBe('Low')
    expect(lo.spread).toBeCloseTo(0.667, 3)
  })
  it('reason text', () => {
    expect(confReason(confidence(r(100, 10))!, 'comps within 1 km')).toBe('10 comps within 1 km, prices close together')
    expect(confReason(confidence([100, 110, 120, 125, 130, 140, 150])!, 'deals')).toBe('only 7 deals, prices fairly spread')
    expect(confReason(confidence([10, 20, 30, 40, 50])!, 'comps within 1 km')).toBe('only 5 comps within 1 km, prices spread widely')
  })
})

describe('filters on the Appendix D set (D.5, §8.15)', () => {
  it('periods: 72 in the last 24 months, 14 in the last 3, 75 any time', () => {
    const n = (p: string) => filtered(DEALS, { ...DEFAULT_BAR, fPeriod: p }, FIXTURE_TYPES, TODAY).length
    expect([n('24'), n('3'), n('9999')]).toEqual([72, 14, 75])
  })
  it('months: whole days over 30.44', () => expect(months('2026-10-05', TODAY)).toBeCloseTo(30 / 30.44, 6))
  it('Filters sheet sections per type, in display order (CD-009)', () => {
    const labels = (name: string | null) => visibleDefs(name ? typeInfoOf(typeKey(name), FIXTURE_TYPES) : null).map((d) => d.label)
    // v2 04 §14: no size band; with no type the sliders and count filters show (K6).
    expect(labels(null)).toEqual(['Lot area (sqm)', 'Floor area (sqm)', 'Bedrooms', 'Bathrooms', 'Parking slots', 'Mode of payment'])
    expect(labels('Residential lot')).toEqual(['Lot area (sqm)', 'Frontage', 'Lot features', 'Terrain and shape', 'Mode of payment'])
    expect(labels('House and lot')).toEqual(['Lot area (sqm)', 'Floor area (sqm)', 'Bedrooms', 'Bathrooms', 'Parking slots', 'Condition', 'Furnishing', 'Mode of payment'])
    expect(labels('Commercial building')).toEqual(['Lot area (sqm)', 'Floor area (sqm)', 'Parking slots', 'Condition', 'Furnishing', 'Mode of payment'])
    expect(labels('Warehouse')).toEqual(['Lot area (sqm)', 'Floor area (sqm)', 'Parking slots', 'Condition', 'Mode of payment'])
    expect(labels('Condo unit')).toEqual(['Floor area (sqm)', 'Bedrooms', 'Bathrooms', 'Parking slots', 'Floor level', 'Furnishing', 'Mode of payment'])
  })
  it('sheet filters: at least, exact match, bands, features; a filter leaves out unrecorded details (BR-030)', () => {
    const lot = typeKey('Residential lot')
    const run = (fx: object, fType = lot) => filtered(DEALS, { fLoc: '', fType, fPeriod: '9999', fx }, FIXTURE_TYPES, TODAY)
    expect(run({ front: 'b' }).every((d) => d.frontage! >= 15 && d.frontage! <= 25)).toBe(true)
    expect(run({ feat: 'corner' }).every((d) => d.corner)).toBe(true)
    const condo = typeKey('Condo unit')
    const c1 = run({ cbeds: '1' }, condo)
    expect(c1.every((d) => d.beds! >= 1)).toBe(true)
    expect(c1.some((d) => d.beds! > 1)).toBe(true)
    expect(run({ cbeds: '1', cbedsx: '1' }, condo).every((d) => d.beds === 1)).toBe(true)
    expect(run({ cbeds: '3', cbedsx: '1' }, condo).every((d) => d.beds! >= 3)).toBe(true)
    expect(run({ cbeds: '0' }, condo).every((d) => d.beds === 0)).toBe(true)
    // With no type, count filters and sliders apply to every deal; deals without the detail drop out.
    const b2 = run({ beds: '2' }, '')
    expect(b2.length).toBeGreaterThan(0)
    expect(b2.every((d) => d.beds !== null && d.beds >= 2)).toBe(true)
    // A filter that is not visible for the type does nothing.
    expect(run({ cbeds: '1' }).length).toBe(run({}).length)
    expect(filtersOn({ fLoc: '', fType: lot, fPeriod: '24', fx: { cbeds: '1', front: 'a' } }, FIXTURE_TYPES)).toBe(2)
  })
  it('a new type keeps the choices that fit and drops the rest (v2 04 §14)', () => {
    const fx = { beds: '2', bedsx: '1' as const, larea: [100, 500] as [number, number], fin: 'Cash' }
    expect(keepFitting(fx, typeInfoOf(typeKey('Residential lot'), FIXTURE_TYPES))).toEqual({ larea: [100, 500], fin: 'Cash' })
    expect(keepFitting(fx, typeInfoOf(typeKey('House and lot'), FIXTURE_TYPES))).toEqual(fx)
    expect(keepFitting(fx, typeInfoOf(typeKey('Condo unit'), FIXTURE_TYPES))).toEqual({ fin: 'Cash' })
  })
  it('sliders with no type use every deal (BR-015)', () => {
    const info = rangeInfo(FDEFS[0], DEALS, '', null)
    const vals = DEALS.map((d) => (d.type.form === 'lot' ? d.area : d.lotArea)).filter((a): a is number => !!a && a > 0)
    expect(info.n).toBe(vals.length)
    expect(info.min).toBeLessThanOrEqual(Math.min(...vals))
    expect(info.max).toBeGreaterThanOrEqual(Math.max(...vals))
  })
  it('slider ends, step and text', () => {
    const t = typeInfoOf(typeKey('Residential lot'), FIXTURE_TYPES)!
    const info = rangeInfo(FDEFS[0], DEALS, typeKey('Residential lot'), t)
    expect(info.min % info.step).toBe(0)
    expect(info.max % info.step).toBe(0)
    expect(info.bins.reduce((a, b) => a + b, 0)).toBe(info.n)
    expect(rangeText(info, info.min, info.max)).toBe('Any')
    expect(rangeText(info, info.min, 500)).toBe('Up to 500')
    expect(rangeText(info, 400, info.max)).toBe('400 and up')
    expect(clampRange(info, 900, 400)).toEqual([400, 900])
    expect(clampRange(info, info.min - 50, info.max + 50)).toBeUndefined()
  })
})

describe('search and sort (§8.7, §7.1.4)', () => {
  it('every word, ignoring case and punctuation (CD-007)', () => {
    expect(searched(DEALS, 'xavier b22-l27').map((d) => d.ref)).toEqual(['L01'])
    expect(searched(DEALS, 'xavier b23')).toHaveLength(0)
    expect(searched(DEALS, '   ')).toHaveLength(75)
    expect(searched(DEALS, 'old masterson').map((d) => d.ref)).toEqual(['X01'])
  })
  it('finds a block and lot typed any way, from its start (#110)', () => {
    for (const q of ['blk 22 lot 27', 'Block 22, Lot 27', 'b22 l27', 'B22L27'])
      expect(searched(DEALS, q).map((d) => d.ref), q).toContain('L01')
    // The same deals either way, and no more.
    expect(searched(DEALS, 'blk 22 lot 27')).toHaveLength(searched(DEALS, 'b22 l27').length)
  })
  it('sorts by each key; ties newest first', () => {
    const pp = sortList(DEALS, 'pp', 'desc').map((d) => d.pp)
    expect(pp).toEqual([...pp].sort((a, b) => b - a))
    const lots = sortList(DEALS.filter((d) => d.type.form === 'house'), 'lot', 'asc').map((d) => d.lotArea ?? 0)
    expect(lots).toEqual([...lots].sort((a, b) => a - b))
    const dates = sortList(DEALS, 'date', 'asc').map((d) => d.date)
    expect(dates).toEqual([...dates].sort())
  })
})

// D.5 "Per deal": per sqm and the panel's link label and asking chip.
const D5: [string, string, string, string][] = [
  ['L01', '₱37,069', 'Zeta ZTP815', '▼ Sold 2.3% below asking'],
  ['L02', '₱36,800', 'Zeta ZTP816', '▲ Sold 3.5% above asking'],
  ['L03', '₱38,192', 'Facebook post', '▼ Sold 5.4% below asking'],
  ['L04', '₱37,500', 'Zeta ZTP901', 'Sold at the asking price'],
  ['L05', '₱36,100', 'Facebook Marketplace', '▼ Sold 5.0% below asking'],
  ['L06', '₱38,508', 'Facebook video', '▼ Sold 4.1% below asking'],
  ['L07', '₱36,896', 'Facebook video', 'Sold at the asking price'],
  ['L08', '₱37,796', 'Facebook post', '▼ Sold 5.1% below asking'],
  ['L09', '₱37,304', '', '▲ Sold 100.0% above asking'],
  ['L10', '₱37,596', 'Lamudi listing', '▼ Sold 4.5% below asking'],
  ['L11', '₱37,893', '', ''],
  ['L12', '₱36,503', '', ''],
  ['L13', '₱37,200', '', ''],
  ['L14', '₱36,700', '', ''],
  ['L15', '₱37,400', '', ''],
  ['L16', '₱37,100', '', ''],
  ['L17', '₱33,500', '', ''],
  ['P01', '₱25,500', '', ''],
  ['P02', '₱25,594', '', ''],
  ['P03', '₱25,393', '', ''],
  ['P04', '₱25,600', 'Carousell listing', ''],
  ['P05', '₱25,692', 'Property24 listing', ''],
  ['P06', '₱25,400', 'Dot Property listing', ''],
  ['P07', '₱25,211', 'YouTube video', ''],
  ['P08', '₱25,708', '', ''],
  ['P09', '₱25,000', 'TikTok video', ''],
  ['G01', '₱30,000', '', ''],
  ['G02', '₱38,000', '', ''],
  ['G03', '₱46,000', '', ''],
  ['G04', '₱55,000', 'Instagram post', ''],
  ['G05', '₱70,000', 'myproperty.ph', ''],
  ['N01', '₱54,000', '', ''],
  ['N02', '₱55,000', 'Zeta ZTP777', ''],
  ['N03', '₱54,000', '', ''],
  ['N04', '₱55,000', '', ''],
  ['N05', '₱54,000', '', ''],
  ['N06', '₱54,000', '', ''],
  ['S01', '₱44,000', '', ''],
  ['S02', '₱44,000', '', ''],
  ['S03', '₱44,000', '', ''],
  ['S04', '₱44,000', '', ''],
  ['I01', '₱9,500', '', ''],
  ['B01', '₱16,000', '', ''],
  ['B02', '₱15,000', '', ''],
  ['A01', '₱100', '', ''],
  ['T01', '₱10,000', '', ''],
  ['T02', '₱15,000', '', '▼ Sold 7.7% below asking'],
  ['U01', '₱26,000', '', ''],
  ['H01', '₱68,000', '', ''],
  ['H02', '₱88,000', '', ''],
  ['H03', '₱74,000', '', ''],
  ['H04', '₱60,000', '', ''],
  ['H05', '₱84,000', '', ''],
  ['H06', '₱72,000', '', ''],
  ['H07', '₱76,000', '', ''],
  ['H08', '₱64,000', '', ''],
  ['H09', '₱80,000', '', ''],
  ['H10', '₱92,000', '', '▼ Sold 1.4% below asking'],
  ['W01', '₱52,000', '', ''],
  ['K01', '₱62,000', '', ''],
  ['K02', '₱62,000', '', ''],
  ['R01', '₱30,000', '', ''],
  ['C01', '₱128,000', '', ''],
  ['C02', '₱140,000', '', ''],
  ['C03', '₱130,000', '', ''],
  ['C04', '₱125,000', '', ''],
  ['C05', '₱136,000', '', ''],
  ['C06', '₱131,000', '', ''],
  ['C07', '₱150,000', '', ''],
  ['C08', '₱122,000', '', ''],
  ['E01', '₱150,000', '', ''],
  ['E02', '₱140,000', '', ''],
  ['O01', '₱1,000,000', '', ''],
  ['X01', '₱30,000', '', ''],
  ['X02', '₱60,000', '', ''],
]

describe('the deal panel for Appendix D deals (v2 06c §4)', () => {
  it.each(D5)('%s', (ref, pp, link, chip) => {
    const d = byRef(ref)
    const f = panelSections(d, null).flatMap((s) => s.fields)
    expect(peso(d.pp)).toBe(pp)
    const l = f.find((x) => x.kind === 'link')
    expect(l && l.kind === 'link' ? linkLabel(l.href) : '').toBe(link)
    expect(d.asking ? askingChip(d.asking, d.price).text : '').toBe(chip)
    // No row without a value.
    expect(f.every((x) => x.kind === 'link' || x.value)).toBe(true)
  })
  it('sections in order Sale, Property, Source; Added by in Source', () => {
    const s = panelSections(byRef('L01'), 'Jong')
    expect(s.map((x) => x.title)).toEqual(['Sale', 'Property', 'Source'])
    expect(s[2].fields.at(-1)).toEqual({ label: 'Added by', kind: 'text', value: 'Jong' })
    expect(s[0].fields.map((x) => x.label).slice(0, 2)).toEqual(['Date sold', 'Last asking price'])
  })
  it('a condo shows Floor level and Floor area, no lot fields', () => {
    const labels = panelSections(byRef('C02'), null).flatMap((s) => s.fields.map((x) => x.label))
    expect(labels).not.toContain('Frontage')
    expect(labels).not.toContain('Lot area')
    expect(labels).toContain('Floor area')
  })
  it('an Area reads "{place} (area)"; a legacy name reads as is', () => {
    const zone = DEALS.find((d) => d.location.kind === 'Zone')!
    expect(panelSections(zone, null)[1].fields[0]).toEqual({ label: 'Subdivision or area', kind: 'text', value: `${zone.location.name} (area)` })
    expect(panelSections(byRef('X01'), null)[1].fields[0].label).toBe('Subdivision or area')
  })
  it('a deal from a listing links to it in the app, never to the website (issue #78, CD-031)', () => {
    const d = { ...byRef('L01'), listingId: 9, code: 'ZTP1109', link: null }
    const from = dealListing(d, [{ id: 9, code: 'ZTP1109', photoCount: 0 }])
    expect(noPhotoCaption(from)).toBe('No photos on the listing')
    expect(panelSections(d, 'Jong', from)[2].fields).toEqual([{ label: 'Listing', kind: 'listing', id: 9, value: 'ZTP1109' }, { label: 'Added by', kind: 'text', value: 'Jong' }])
    const gone = dealListing(d, [])
    expect(noPhotoCaption(gone)).toBe('No photos · the listing was deleted')
    expect(panelSections(d, null, gone)[2].fields).toEqual([{ label: 'Listing', kind: 'text', value: 'ZTP1109' }])
    expect(noPhotoCaption(dealListing({ ...d, listingId: null }, []))).toBe('No photos · not a Zeta listing')
  })
  it('names the details by what they are, never "Property details" (#120, B2)', () => {
    expect([detailsName('Subdivision', 'lot'), detailsName('Subdivision', 'condo'), detailsName('Zone', 'lot'), detailsName('Zone', 'condo')]).toEqual([
      'Block and lot',
      'Unit number',
      'Street address',
      'Street address',
    ])
    const names = (d: (typeof DEALS)[number]) => panelSections({ ...d, details: 'X' }, null)[1].fields.map((f) => f.label)
    expect(names(byRef('L01'))).toContain('Block and lot')
    expect(names(DEALS.find((d) => d.type.form === 'condo' && d.location.kind !== 'Zone')!)).toContain('Unit number')
    expect(names(DEALS.find((d) => d.location.kind === 'Zone')!)).toContain('Street address')
  })
  it('title and facts line', () => {
    const d = byRef('L01')
    expect(dealTitle(d)).toBe(d.details ? `${d.location.name}, ${d.details}` : d.location.name)
    expect(factsLine({ ...d, type: { ...d.type, form: 'lot' }, area: 580, frontage: 20, beds: null, baths: null, parking: null })).toBe('580 sqm lot, 20 m frontage')
    expect(factsLine({ ...d, type: { ...d.type, form: 'house' }, area: 90, lotArea: 120, beds: 3, baths: 2, parking: 1 })).toBe('3 BR, 2 BA, 1 parking, 120 sqm lot, 90 sqm floor')
  })
})

describe('period cutoff equals the months() rule (NFR-002 optimisation)', () => {
  it('for every fixture deal, period and several "today"s', () => {
    const days = ['2026-11-04', '2026-03-01', '2026-02-28', '2027-01-01']
    for (const today of days)
      for (const p of [3, 6, 12, 24, 36])
        for (const d of DEALS) expect(d.date >= periodCutoff(today, p), `${d.ref} ${today} ${p}`).toBe(months(d.date, today) <= p)
    expect(periodCutoff('2026-11-04', 9999)).toBe('0000-01-01')
  })
})
