import { describe, expect, it } from 'vitest'

import type { DealJSON } from '@/lib/data'
import { propertyKey } from '@/lib/deals'
import { pesoShort } from '@/lib/format'
import {
  checkClose,
  checkListing,
  checkOff,
  commHint,
  commText,
  compsLine,
  daysOffNotCounted,
  daysOnMarket,
  dealFromListing,
  finWord,
  fixUrl,
  furnWord,
  kindWord,
  lPriceLabel,
  lSash,
  listingDuplicates,
  listingMatches,
  listingSearchText,
  mediaSite,
  needsAttention,
  parsePeso,
  pcChip,
  pcMini,
  phoneInput,
  phoneTyped,
  phoneProblem,
  phoneSaved,
  phoneSpaced,
  prShort,
  prSteps,
  priceCheck,
  priceGuide,
  priceTag,
  safeHref,
  socParse,
  socShown,
  statusWord,
  tourButton,
  type CloseInput,
  type ListingFacts,
  type ListingForDeal,
  type ListingInput,
} from '@/lib/listings'

// v2 PRD part 04 rules, with the test values of part 10 §6 (T-F-*, T-U-*). Today is 28 Nov 2026.
const TODAY = '2026-11-28'
const LOT = { form: 'lot', category: 'Residential' } as const

const facts = (o: Partial<ListingFacts> = {}): ListingFacts => ({
  id: 1, code: 'ZTP1001', status: 'Active', mode: 'Sale', placeId: 10, phaseId: null, propertyKey: 'b5l6', type: LOT, kind: 'Subdivision', details: 'B5 L6',
  area: 300, lotArea: null, frontage: null, lat: 8.48, lng: 124.66, title: 'Ridge-view lot', description: null, price: 9_000_000, prevPrice: null, priceChangedOn: null,
  dateListed: '2026-11-01', createdOn: '2026-11-01', reservedOn: null, closedPrice: null, closedOn: null, offOn: null,
  agreementType: 'Non-exclusive', agreementEndsOn: null, compsDealRemoved: false, photoCount: 3, hasAgreement: true, imported: false, webExact: false,
  periods: [{ startedOn: '2026-11-01', endedOn: null }], ...o,
})

describe('days on market (T-F-DOM-01..07, BR-019)', () => {
  const dom = (periods: ListingFacts['periods'], o: Partial<ListingFacts> = {}) => {
    const l = facts({ dateListed: periods[0]?.startedOn ?? null, periods, ...o })
    return [daysOnMarket(l, TODAY), daysOffNotCounted(l)]
  }
  it('the seven stories', () => {
    expect(dom([{ startedOn: '2026-10-01', endedOn: null }])).toEqual([58, 0])
    expect(dom([{ startedOn: '2026-10-01', endedOn: '2026-10-15' }, { startedOn: '2026-10-27', endedOn: '2026-11-10' }], { status: 'Closed' })).toEqual([28, 12])
    expect(dom([{ startedOn: '2026-10-01', endedOn: '2026-10-20' }, { startedOn: '2026-10-25', endedOn: null }])).toEqual([53, 5])
    expect(dom([{ startedOn: '2026-10-01', endedOn: '2026-10-15' }, { startedOn: '2026-10-15', endedOn: null }])).toEqual([58, 0])
    expect(daysOnMarket(facts({ status: 'Draft', dateListed: null, periods: [] }), TODAY)).toBeNull()
    expect(daysOnMarket(facts({ dateListed: '2026-12-02', periods: [{ startedOn: '2026-12-02', endedOn: null }] }), TODAY)).toBeNull()
    const before = dom([{ startedOn: '2026-10-01', endedOn: '2026-10-15' }], { status: 'Off' })[0]!
    const after = dom([{ startedOn: '2026-09-15', endedOn: '2026-10-15' }], { status: 'Off' })[0]!
    expect(after - before).toBe(16)
  })
})

describe('property key and same property (T-F-KEY, T-F-DUP, BR-021)', () => {
  it('reads block and lot, units and addresses', () => {
    for (const s of ['B5 L6', 'Blk 5 Lot 6', 'Block 5, Lot 6', 'b5-l6', 'B5/L6', 'Block5 Lot6', 'BLK5LOT6', 'B05 L06', 'Lot 6 Block 5', 'L6 B5']) expect(propertyKey(s), s).toBe('b5l6')
    expect(['B5 L16', 'B15 L6', 'Block 5 Lot 6A', 'Lot 5 Block 6'].map(propertyKey)).toEqual(['b5l16', 'b15l6', 'b5l6a', 'b6l5'])
    expect(['5-6', 'Unit 12A', '#12A', '12-A', 'Blk 40 Lot 1', 'B40 L1'].map(propertyKey)).toEqual(['56', '12a', '12a', '12a', 'b40l1', 'b40l1'])
  })
  it('two phases are not a duplicate; a missing phase is; a sold one never is', () => {
    type Dup = Pick<ListingFacts, 'id' | 'status' | 'placeId' | 'phaseId' | 'propertyKey'>
    const a: Dup = { id: 1, status: 'Active', placeId: 10, phaseId: 1, propertyKey: 'b5l6' }
    expect(listingDuplicates(a, [{ ...a, id: 2, phaseId: 2 }])).toHaveLength(0)
    expect(listingDuplicates(a, [{ ...a, id: 2, phaseId: null }])).toHaveLength(1)
    expect(listingDuplicates(a, [{ ...a, id: 2, status: 'Closed' }])).toHaveLength(0)
    expect(listingDuplicates({ ...a, propertyKey: '' }, [{ ...a, id: 2, propertyKey: '' }])).toHaveLength(0)
  })
})

describe('listing search (T-F-SEARCH-01..05, BR-022)', () => {
  const text = listingSearchText({
    code: 'ZTP1042', title: 'Ridge-view lot', details: 'B5 L6', place: 'Xavier Estates', barangay: 'Balulang', city: 'Cagayan de Oro City',
    region: 'Northern Mindanao', phase: 'Phase 1', type: 'Residential lot', description: null, sellerName: 'Maria Santos', sellerEmail: null, teamNotes: null,
    mode: 'Sale', status: 'Active',
  })
  it('finds block and lot typed any way, needs every word, knows CDO, never phones, takes symbols as text', () => {
    expect(listingMatches('blk 5 lot 6', text, 'b5l6')).toBe(true)
    expect(listingMatches('Block 5, Lot 6', text, 'b5l6')).toBe(true)
    expect(listingMatches('xavier ztp10', text, 'b5l6')).toBe(true)
    expect(listingMatches('xavier ztp99', text, 'b5l6')).toBe(false)
    expect(listingMatches('cdo', text, 'b5l6')).toBe(true)
    expect(listingMatches('9178512752', text, 'b5l6')).toBe(false)
    expect(() => listingMatches('( [ \\ *', text, 'b5l6')).not.toThrow()
    expect(text).toContain('active')
  })
})

describe('needs attention, boundaries (T-F-ATT-01..10, BR-023)', () => {
  const texts = (o: Partial<ListingFacts>, dups: { code: string | null }[] = []) => needsAttention(facts(o), TODAY, dups).map((a) => a.text)
  it('agreement end: 30 days shows, 31 does not; today; ended', () => {
    expect(texts({ agreementEndsOn: '2026-12-28' })).toEqual(['Agreement ends in 30 days'])
    expect(texts({ agreementEndsOn: '2026-12-29' })).toEqual([])
    expect(texts({ agreementEndsOn: '2026-11-29' })).toEqual(['Agreement ends in 1 day'])
    expect(texts({ agreementEndsOn: TODAY })).toEqual(['Agreement ends today'])
    expect(texts({ agreementEndsOn: '2026-11-03' })).toEqual(['Agreement ended 3 Nov 2026'])
  })
  it('missing pieces in one line, in order, with the first one’s icon and fix', () => {
    const a = needsAttention(facts({ price: null, title: '', area: null }), TODAY)
    expect(a.map((x) => x.text)).toEqual(['No price, title, lot area'])
    expect(a[0].icon).toBe('tag')
    expect(a[0].fix).toEqual({ step: 5, field: 'price' })
    expect(texts({ photoCount: 0, lat: null, lng: null })).toEqual(['No photos, map pin'])
  })
  it('reserved 31 shows, 30 does not; no price change 91 shows, 90 does not; draft 8 shows, 7 does not', () => {
    expect(texts({ status: 'Reserved', reservedOn: '2026-10-28' })).toEqual(['Reserved for 31 days'])
    expect(texts({ status: 'Reserved', reservedOn: '2026-10-29' })).toEqual([])
    expect(texts({ dateListed: '2026-08-29', periods: [{ startedOn: '2026-08-29', endedOn: null }] })).toEqual(['No price change in 91 days'])
    expect(texts({ dateListed: '2026-08-30', periods: [{ startedOn: '2026-08-30', endedOn: null }] })).toEqual([])
    expect(texts({ status: 'Draft', dateListed: null, periods: [], createdOn: '2026-11-20' })).toEqual(['Still a draft after 8 days'])
    expect(texts({ status: 'Draft', dateListed: null, periods: [], createdOn: '2026-11-21' })).toEqual([])
  })
  it('agreement file, exclusive end date, duplicates; nothing for Sold or Off', () => {
    expect(texts({ hasAgreement: false })).toEqual(['No listing agreement attached yet'])
    expect(texts({ agreementType: 'Exclusive' })).toEqual(['Exclusive agreement has no end date'])
    expect(texts({}, [{ code: 'ZTP1001' }, { code: 'ZTP1002' }])).toEqual(['Same property as ZTP1001, ZTP1002'])
    expect(texts({}, [{ code: null }])).toEqual(['Same property as another listing'])
    expect(texts({}, [{ code: 'ZTP1' }, { code: null }])).toEqual(['Same property as 2 other listings'])
    expect(texts({ status: 'Closed', hasAgreement: false, price: null })).toEqual([])
    expect(texts({ status: 'Off', hasAgreement: false })).toEqual([])
  })
})

describe('card label and Comps line (T-F-SASH-01..04, 04 §7.4)', () => {
  it('needs attention, status, price drop, new', () => {
    const sash = (o: Partial<ListingFacts>) => {
      const l = facts(o)
      return lSash(l, TODAY, needsAttention(l, TODAY))?.text ?? null
    }
    expect(sash({ hasAgreement: false })).toBe('Needs attention')
    expect(sash({ status: 'Reserved', reservedOn: '2026-11-20' })).toBe('Reserved')
    expect(sash({ prevPrice: 9_500_000, priceChangedOn: '2026-11-18' })).toBe('Price drop')
    expect(sash({ dateListed: '2026-11-21', periods: [{ startedOn: '2026-11-21', endedOn: null }] })).toBe('New')
    expect(sash({ dateListed: '2026-11-20', periods: [{ startedOn: '2026-11-20', endedOn: null }] })).toBeNull()
    expect(sash({ status: 'Closed', mode: 'Rent', closedPrice: 30_000, closedOn: TODAY })).toBe('Leased')
  })
  it('the Comps line for each situation', () => {
    const sold = facts({ status: 'Closed', closedPrice: 9_000_000, closedOn: TODAY })
    const line = (l: ListingFacts, o: { liveDeal: boolean; compsCity: boolean }) => compsLine(l, { ...o, city: 'Iligan City' })?.text
    expect(line(sold, { liveDeal: true, compsCity: false })).toMatch(/^Not used for comps while Iligan City is off/)
    expect(line(sold, { liveDeal: true, compsCity: true })).toBe('Added to the closed deals.')
    expect(line({ ...sold, closedPrice: null }, { liveDeal: false, compsCity: true })).toBe('Not in the comps, because the sold price is not known.')
    expect(line(sold, { liveDeal: false, compsCity: false })).toBe('Not in the comps, because Iligan City is not used for comps yet.')
    expect(line(sold, { liveDeal: false, compsCity: true })).toBe('Not in the comps yet.')
    expect(line({ ...sold, compsDealRemoved: true }, { liveDeal: false, compsCity: true })).toBe('Not in the comps.')
    expect(compsLine(facts(), { liveDeal: false, compsCity: true, city: 'x' })).toBeNull()
  })
})

describe('listing form checks, in order (T-F-CHECK-L*, BR-024)', () => {
  const ok: ListingInput = {
    soft: false, imported: false, past: false, agreementType: 'Non-exclusive', mode: 'Sale', form: 'lot', pin: '8.48930, 124.66200', placeId: 10, kind: 'Subdivision', barangayId: null, details: 'B5 L6',
    area: '300', lotArea: '', frontage: '', price: '9,000,000', dateListedByHand: false, dateListed: '', title: 'Ridge-view lot',
    yearBuilt: '', floorLevel: '', agreementSignedOn: '', agreementEndsOn: '', commissionType: null, commissionValue: '',
    phoneCountry: 'PH', phone: '', email: '', socialPlatform: 'Facebook', social: '', videoUrl: '', tourUrl: '', today: TODAY,
  }
  const c = (o: Partial<ListingInput>) => checkListing({ ...ok, ...o })
  it('a complete listing passes; the first failure wins', () => {
    expect(c({})).toBeNull()
    expect(c({ pin: 'abc', placeId: null })?.field).toBe('pin')
  })
  it('rows 1 to 14', () => {
    expect(c({ pin: 'abc' })?.message).toBe('Enter the pin as latitude, longitude, for example 8.48930, 124.66200, or click the map.')
    expect(c({ pin: '124.662, 8.4893' })?.message).toBe('That pin is outside the Philippines. Check that latitude comes first and longitude second.')
    expect(c({ pin: '' })?.message).toBe('Add the map pin. Paste it from Google Maps or click the map. A draft can be saved without it.')
    expect(c({ placeId: null })?.message).toBe('Choose the subdivision or area.')
    expect(c({ kind: 'Zone', frontage: '20' })?.message).toBe('Choose the barangay. An area outside subdivisions can run through more than one.')
    expect(c({ details: '' })?.message).toBe('Enter the property details, such as the block and lot.')
    expect(c({ details: '', form: 'condo' })?.message).toBe('Enter the property details, such as the tower and unit number.')
    expect(c({ area: '' })?.message).toBe('Enter the lot area in sqm.')
    expect(c({ area: '5' })?.message).toBe('Check the lot area. It should be between 10 and 1,000,000 sqm.')
    expect(c({ form: 'house', lotArea: '' })?.message).toBe('Enter the lot area in sqm, from the title.')
    expect(c({ form: 'house', lotArea: '5' })?.message).toBe('Check the lot area. It should be between 10 and 1,000,000 sqm.')
    expect(c({ frontage: '3000' })?.message).toBe('Check the frontage. It should be between 1 and 2,000 metres.')
    expect(c({ kind: 'Zone', barangayId: 5 })?.message).toBe('A lot outside a subdivision needs its frontage in metres.')
    expect(c({ price: '' })?.message).toBe('Enter the asking price.')
    expect(c({ price: '', mode: 'Rent' })?.message).toBe('Enter the monthly rent.')
    expect(c({ price: '20000' })?.message).toBe('That works out to ₱67 per sqm, which looks wrong. Check the area and the price.')
    expect(c({ price: '9000000', mode: 'Rent' })?.message).toBe('That works out to ₱30,000 per sqm a month, which looks wrong. Check the area and the rent.')
  })
  it('rows 15 to 29', () => {
    expect(c({ dateListedByHand: true })?.message).toBe('Enter the date listed.')
    expect(c({ dateListedByHand: true, dateListed: '2026-11-29' })?.message).toBe('The date listed is in the future.')
    expect(c({ title: 'Lot' })?.message).toBe('Enter a short title, such as ridge-view lot in Xavier Estates.')
    expect(c({ form: 'house', lotArea: '300', yearBuilt: '2028' })?.message).toBe('Check the year built.')
    expect(c({ form: 'house', lotArea: '300', yearBuilt: '2027' })).toBeNull()
    expect(c({ form: 'condo', floorLevel: '0' })?.message).toBe('Check the floor level.')
    expect(c({ agreementSignedOn: '2026-11-10', agreementEndsOn: '2026-11-09' })?.message).toBe('The end date is before the date signed.')
    expect(c({ commissionType: 'Rate', commissionValue: 'abc' })?.message).toBe('Enter the commission as a number.')
    expect(c({ commissionType: 'Rate', commissionValue: '25' })?.message).toBe('Check the commission rate. It should be between 0.1% and 20%.')
    expect(c({ commissionType: 'Fixed', commissionValue: '500' })?.message).toBe('Check the fixed commission. Enter the full peso amount, such as 300,000.')
    expect(c({ phone: '917 851 275' })?.message).toBe('Check the mobile number. A Philippine mobile number has 10 digits after +63, like 917 123 4567.')
    expect(c({ phone: '12345', phoneCountry: 'SG' })?.message).toBe('Check the mobile number. Leave out the country code; it is picked on the left.')
    expect(c({ email: 'maria@' })?.message).toBe('That email does not look right.')
    expect(c({ social: 'maria santos', socialPlatform: 'Instagram' })?.message).toBe('Check the Instagram account. Enter a username without spaces, or paste the profile link.')
    expect(c({ social: 'maria', socialPlatform: 'Other' })?.message).toBe('Enter the full link, such as https://….')
    expect(c({ videoUrl: 'not a link' })?.message).toBe('That video link does not look right. Paste the full link, such as https://youtu.be/...')
    expect(c({ tourUrl: 'nope' })?.message).toBe('That 360 tour link does not look right. Paste the full link, such as https://my.matterport.com/show/?m=...')
  })
  it('soft saves skip the publish-only rows; rows 32 and 33 check against the saved listing', () => {
    expect(c({ soft: true, pin: '', details: '', area: '', price: '', title: '' })).toBeNull()
    expect(c({ soft: true, area: '5' })?.field).toBe('area')
    expect(c({ mode: 'Rent', price: '30000', saved: { status: 'Closed', mode: 'Sale', firstPeriodEnd: null } })?.message).toBe('This listing is already sold. Reopen it before changing it between for sale and for rent.')
    expect(c({ dateListed: '2026-11-20', saved: { status: 'Off', mode: 'Sale', firstPeriodEnd: { on: '2026-11-15', reason: 'off_market' } } })?.message).toBe('The date listed is after the day it left the market, 15 Nov 2026.')
  })
})

describe('status dialog checks (T-F-CHECK-S01..S11)', () => {
  const base: CloseInput = { action: 'close', mode: 'Sale', form: 'lot', date: '2026-11-20', price: '9,000,000', today: TODAY, dateListed: '2026-11-01', makesDeal: true, area: 300, hasPin: true, asking: 9_500_000, sameSale: null }
  const m = (o: Partial<CloseInput>) => checkClose({ ...base, ...o })?.message
  it('each row', () => {
    expect(checkClose(base)).toBeNull()
    expect(m({ date: '' })).toBe('Enter the date sold.')
    expect(m({ date: '', mode: 'Rent' })).toBe('Enter the date leased.')
    expect(m({ date: '2026-11-29' })).toBe('That date is in the future.')
    expect(m({ date: '2026-10-31' })).toBe('That date is before the listing date of 1 Nov 2026.')
    expect(m({ mode: 'Rent', price: '' })).toBe('Enter the monthly rent agreed.')
    expect(m({ action: 'addPrice', price: '' })).toBe('Enter the sold price.')
    expect(m({ area: null })).toBe('Add the lot area to the listing first, so the closed deal has a price per sqm.')
    expect(m({ hasPin: false })).toBe('Add the map pin to the listing first, so the closed deal can be found as a comp.')
    expect(m({ price: '20000', asking: null })).toBe('That works out to ₱67 per sqm, which looks wrong. Check the sold price and the listing’s area.')
    expect(m({ asking: 4_000_000 })).toBe('The asking price of ₱4,000,000 looks far below this sold price. Check the number.')
    expect(m({ price: '3,000,000', asking: 9_500_000 })).toBe('The sold price is far below the asking price of ₱9,500,000. Check the number.')
    const same = checkClose({ ...base, sameSale: { place: 'Xavier Estates', details: 'B5 L6', price: 9_000_000, date: '2026-11-20' } })
    expect(same?.message).toBe('This sale is already in the closed deals: Xavier Estates, B5 L6, ₱9,000,000, sold 20 Nov 2026. Delete that deal first, then mark this listing sold, so the sale is not counted twice.')
    expect(same?.useDeal).toBe(true)
    // No deal is made: checks 6 to 11 do not run.
    expect(m({ makesDeal: false, area: null, hasPin: false })).toBeUndefined()
  })
  it('take off the market', () => {
    expect(checkOff({ date: '', today: TODAY, dateListed: '2026-11-01' })?.message).toBe('Enter the date.')
    expect(checkOff({ date: '2026-11-30', today: TODAY, dateListed: '2026-11-01' })?.message).toBe('That date is in the future.')
    expect(checkOff({ date: '2026-10-30', today: TODAY, dateListed: '2026-11-01' })?.message).toBe('That date is before the listing date of 1 Nov 2026.')
  })
})

describe('price check, guide and commission (T-F-PC-*, T-F-GUIDE-01, T-F-COMM-01..04)', () => {
  const deal = (pp: number, o: Partial<DealJSON & { listingId: number | null }> = {}) =>
    ({ location: { id: 10, name: 'Xavier Estates', kind: 'Subdivision' }, type: { id: 7, name: 'Residential lot', form: 'lot', category: 'Residential' }, pp, date: '2026-10-01', listingId: null, ...o }) as DealJSON & { listingId: number | null }
  // Set B: middle 34,500.
  const peers = [34_000, 34_250, 34_250, 34_750, 34_750, 35_000].map((pp) => deal(pp))
  const l = (pricePerSqm: number) => ({ id: 1, placeId: 10, typeId: 7, mode: 'Sale' as const, status: 'Active' as const, price: pricePerSqm * 100, area: 100 })
  it('chips at 3%, under 3%, -10% and over 999%', () => {
    const pc = (pp: number) => priceCheck(l(pp), peers, { compsCity: true, today: TODAY })
    expect(pcMini(pc(35_535), 'Xavier Estates')?.text).toBe('▲ 3% vs sold')
    expect(pcChip(pc(35_535))).toBe('▲ 3% above sold prices here')
    expect(pcMini(pc(33_500), 'Xavier Estates')).toBeNull()
    expect(pcChip(pc(33_500))).toBe('In line with sold prices here')
    expect(pcMini(pc(31_050), 'Xavier Estates')).toMatchObject({ text: '▼ 10% vs sold', cls: 'down', title: '10% below the middle sold price per sqm in Xavier Estates' })
    expect(pcMini(pc(400_000), 'x')?.text).toBe('▲ over 999% vs sold')
  })
  it('null for a rental, Closed, a non-comps city, no area; the listing’s own sale is left out', () => {
    expect(priceCheck({ ...l(35_000), mode: 'Rent' }, peers, { compsCity: true, today: TODAY })).toBeNull()
    expect(priceCheck({ ...l(35_000), status: 'Closed' }, peers, { compsCity: true, today: TODAY })).toBeNull()
    expect(priceCheck(l(35_000), peers, { compsCity: false, today: TODAY })).toBeNull()
    expect(priceCheck({ ...l(35_000), area: null }, peers, { compsCity: true, today: TODAY })).toBeNull()
    const five = [...peers.slice(0, 4), deal(35_000, { listingId: 1 })]
    expect(priceCheck(l(35_000), five, { compsCity: true, today: TODAY })).toEqual({ n: 4 })
  })
  it('the step 5 guide: red line over 35%, not at 35%', () => {
    const g = (pp: number) => priceGuide({ ...l(pp), type: LOT, place: 'Xavier Estates' }, peers, { compsCity: true, today: TODAY })
    expect(g(34_500 * 1.36).some((x) => x.warn)).toBe(true)
    expect(g(34_500 * 1.35).some((x) => x.warn)).toBe(false)
    expect(g(34_500).map((x) => x.text)).toContain('Your price is in line with the middle.')
    expect(g(34_500)[1].text).toBe('6 closed deals of this type in Xavier Estates in the last 2 years: middle ₱34,500 / sqm, range ₱34,250 to ₱34,750.')
  })
  it('commission hint and text', () => {
    expect(commHint('Sale', 'Rate', 5, 11_500_000)).toBe('About ₱575,000 at the asking price')
    expect(commHint('Sale', 'Fixed', 500_000, 11_500_000)).toBe('That is 4.3% of the asking price')
    expect(commHint('Rent', 'Fixed', 35_000, 35_000)).toBe('That is 1 month of rent')
    expect(commHint('Rent', 'Fixed', 52_500, 35_000)).toBe('That is 1.5 months of rent')
    expect(commText('Sale', 'Rate', 5.5, 11_500_000)).toBe('5.5% (about ₱632,500 at the asking price)')
    expect(commText('Sale', 'Fixed', 300_000, 11_500_000)).toBe('₱300,000 fixed')
  })
})

describe('price words and the price picker (T-F-FMT-*, T-F-PRICE-*)', () => {
  it('pesoShort and priceTag', () => {
    expect([1.2e9, 3.85e12, 21.5e6, 20e6, 1_234_567, 999_999].map(pesoShort)).toEqual(['₱1.2B', '₱3,850B', '₱21.5M', '₱20M', '₱1.23M', '₱999,999'])
    expect([priceTag('Sale', 21_500_000), priceTag('Sale', 950_000), priceTag('Sale', 500), priceTag('Rent', 35_000), priceTag('Sale', null)]).toEqual(['₱21.5M', '₱950k', '₱500', '₱35k/mo', 'No price'])
  })
  it('steps, short labels, button text, typed amounts', () => {
    expect(prSteps('Sale', 3_200_000).at(-1)).toBe(5e6)
    expect(prSteps('Sale', 21_500_000).at(-1)).toBe(25e6)
    expect(prSteps('Sale', 1.2e9).at(-1)).toBe(1e9)
    expect(prSteps('Rent', 12_000).at(-1)).toBe(20_000)
    expect([prShort('Sale', 10e6), prShort('Sale', 20e6), prShort('Sale', 1.5e6), prShort('Rent', 25_000)]).toEqual(['₱10M', '₱20M', '₱1.5M', '₱25k'])
    expect([lPriceLabel('Sale', null, null), lPriceLabel('Sale', 2e6, 8e6), lPriceLabel('Sale', 8e6, null), lPriceLabel('Rent', null, 25_000)]).toEqual(['Any price', '₱2M to ₱8M', '₱8M and up', 'Up to ₱25k/mo'])
    expect(['8M', '8.5m', '25k', '8,000,000', '8'].map((t) => parsePeso(t, 'Sale'))).toEqual([8e6, 8.5e6, 25_000, 8e6, 8e6])
    expect(parsePeso('8', 'Rent')).toBe(8000)
    expect(parsePeso('abc', 'Sale')).toBeNaN()
    expect(parsePeso('₱ 2 million', 'Sale')).toBe(2e6)
  })
})

describe('mobile number (T-U-PHONE-01..06)', () => {
  it('drops a leading 0, moves a pasted code, spaces 3-3-4, checks', () => {
    const a = phoneInput('09178512752', 'PH')
    expect(phoneSpaced(a)).toBe('917 851 2752')
    expect(phoneSaved(a)).toBe('+63 917 851 2752')
    const b = phoneInput('+639178512752', 'SG')
    expect(b).toEqual({ country: 'PH', digits: '9178512752' })
    const us = phoneInput('+14155550100', 'US')
    expect(phoneSaved(us)).toBe('+1 415 555 0100')
    expect(phoneInput('+14155550100', 'CA').country).toBe('CA')
    expect(phoneProblem(phoneInput('917 851 275', 'PH'))).toMatch(/^Check the mobile number. A Philippine/)
    expect(phoneProblem(phoneInput('12345', 'JP'))).toMatch(/Leave out the country code/)
    expect(phoneProblem(phoneInput('', 'PH'))).toBeNull()
    expect(phoneSpaced({ country: 'SG', digits: '91234567' })).toBe('912 345 67')
    expect(phoneInput('639178512752', 'PH').digits).toBe('9178512752')
  })
})

describe('social media (T-U-SOC-01..08)', () => {
  it('the table of 04 §10.4', () => {
    expect(socParse('Facebook', 'maria.santos')).toEqual({ platform: 'Facebook', url: 'https://facebook.com/maria.santos', user: 'maria.santos' })
    expect(socParse('Facebook', 'https://www.instagram.com/mariasantos/?hl=en')).toEqual({ platform: 'Instagram', url: 'https://instagram.com/mariasantos', user: 'mariasantos' })
    expect(socParse('Facebook', 'm.facebook.com/profile.php?id=10001')).toEqual({ platform: 'Facebook', url: 'https://facebook.com/profile.php?id=10001', user: '10001' })
    expect(socParse('TikTok', '@maria')).toEqual({ platform: 'TikTok', url: 'https://tiktok.com/@maria', user: 'maria' })
    expect(socParse('LinkedIn', 'ph.linkedin.com/in/maria-santos')).toEqual({ platform: 'LinkedIn', url: 'https://linkedin.com/in/maria-santos', user: 'maria-santos' })
    expect(socParse('X', 'twitter.com/maria')).toEqual({ platform: 'X', url: 'https://x.com/maria', user: 'maria' })
    expect(socParse('Instagram', 'maria santos')).toBeNull()
    expect(socParse('Other', 'maria')).toBeNull()
    const other = socParse('Other', 'https://www.example.com/maria/')!
    expect(socShown(other)).toBe('example.com/maria')
    expect(socShown(socParse('Instagram', 'maria')!)).toBe('@maria')
  })
})

describe('links and labels (T-U-LINK-01..05, T-U-LABEL-01..06)', () => {
  it('the mobile number is spaced while typing (issue #83)', () => {
    const type = (s: string, country: 'PH' | 'US' = 'PH') => {
      let st = { text: '', caret: 0, country: country as ReturnType<typeof phoneTyped>['country'] }
      for (const ch of s) st = phoneTyped(st.text.slice(0, st.caret) + ch + st.text.slice(st.caret), st.caret + 1, st.country)
      return [st.country, st.text, st.caret]
    }
    expect(type('09170000000')).toEqual(['PH', '917 000 0000', 12])
    expect(type('639178512752')).toEqual(['PH', '917 851 2752', 12])
    expect(type('+61412345678')).toEqual(['AU', '412 345 678', 11])
    expect(phoneTyped('+63 917 851 2752', 16, 'US')).toMatchObject({ country: 'PH', text: '917 851 2752' })
    // Typing in the middle keeps the cursor beside the new digit.
    expect(phoneTyped('9175 000 000', 4, 'PH')).toMatchObject({ text: '917 500 0000', caret: 5 })
  })
  it('links', () => {
    expect(safeHref('javascript:alert(1)')).toBe('')
    expect(fixUrl('youtu.be/x')).toBe('https://youtu.be/x')
    expect(fixUrl('no spaces allowed')).toBeNull()
    // Other kinds of links are refused; a port is not one (issue #94).
    for (const bad of ['javascript:alert(1)', 'JavaScript:alert(a.b)', 'mailto:a@example.com', 'data:text/html,x', 'ftp://example.com/a', 'a.b:c.d']) expect(fixUrl(bad), bad).toBeNull()
    expect(fixUrl('youtu.be/abc')).toBe('https://youtu.be/abc')
    expect(fixUrl('youtu.be/abc?t=1:20')).toBe('https://youtu.be/abc?t=1:20')
    expect(fixUrl('example.com:8080/tour')).toBe('https://example.com:8080/tour')
    expect(fixUrl('http://example.com/a')).toBe('http://example.com/a')
    expect(mediaSite('https://my.matterport.com/show/?m=abc')).toBe('Matterport')
    expect(tourButton('https://my.matterport.com/show/?m=abc')).toBe('Matterport 360 tour')
  })
  it('labels', () => {
    expect([statusWord('Closed', 'Sale'), statusWord('Closed', 'Rent'), statusWord('Off', 'Sale'), finWord('Bank loan'), furnWord('Furnished'), kindWord('Zone')]).toEqual([
      'Sold', 'Leased', 'Off market', 'Bank financing', 'Fully furnished', 'Area',
    ])
  })
})

describe('the closed deal made from a sold listing (02 §5 S7, decision 3)', () => {
  const sold: ListingForDeal = {
    ...facts({ status: 'Closed', closedPrice: 9_000_000, closedOn: '2026-11-20', price: 9_500_000, periods: [{ startedOn: '2026-11-01', endedOn: '2026-11-20' }] }),
    typeId: 7, details: 'B5 L6', frontage: 20, corner: true, ridgeView: false, terrain: 'Flat', condition: 'Like new', yearBuilt: null, floorLevel: null,
    furnishing: null, beds: null, baths: null, parking: null, parkingIncluded: null, storeys: null, paymentMode: 'Cash',
  }
  it('takes the sale, the days to sell and the asking price; drops values deals cannot hold', () => {
    const d = dealFromListing(sold, TODAY)!
    expect(d).toMatchObject({ listingId: 1, locationId: 10, typeId: 7, price: 9_000_000, date: '2026-11-20', dom: 19, asking: 9_500_000, codeOrLink: 'ZTP1001', pin: '8.48000, 124.66000', fin: 'Cash', cond: null })
    expect(dealFromListing({ ...sold, mode: 'Rent' }, TODAY)).toBeNull()
    expect(dealFromListing({ ...sold, closedPrice: null }, TODAY)).toBeNull()
    expect(dealFromListing({ ...sold, lat: null, lng: null }, TODAY)).toBeNull()
  })
})
