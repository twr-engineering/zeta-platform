import { describe, expect, it } from 'vitest'

import { needsAttention, checkListing, type ListingFacts, type ListingInput } from '@/lib/listings'
import { blankForm, detailsLabel, needList, type FormCtx, type LForm } from '@/lib/listings/form'
import { publishNeeds, stepNeedText, stepNoteItems, type NeedFacts } from '@/lib/listings/needs'

// Issue #120 parts A3 and A4: what publishing needs, the same list on the form's Review step and a draft's panel.
const LOT = { form: 'lot', category: 'Residential' } as const
const none: NeedFacts = {
  mode: 'Sale', form: 'lot', kind: null, hasPlace: false, hasPin: false, hasBarangay: false, details: null, area: null, lotArea: null, frontage: null,
  title: null, price: null, agreementType: null, imported: false,
}
const labels = (o: Partial<NeedFacts>) => publishNeeds({ ...none, ...o }).map((n) => n.label)
const full: Partial<NeedFacts> = { kind: 'Subdivision', hasPlace: true, hasPin: true, details: 'B5 L6', area: 300, title: 'Ridge-view lot', price: 9e6, agreementType: 'Exclusive' }

describe('publishNeeds (A4)', () => {
  it('lists everything in order, with at most one item for the place', () => {
    expect(labels({ form: null })).toEqual(['Property type', 'Map pin', 'Subdivision or area', 'Area', 'Title', 'Asking price', 'Agreement type'])
    expect(labels({ kind: 'Subdivision', hasPlace: true })).toEqual(['Map pin', 'Block and lot', 'Lot area', 'Title', 'Asking price', 'Agreement type'])
    expect(labels({ kind: 'Zone', hasPlace: true, mode: 'Rent' })).toEqual(['Map pin', 'Barangay', 'Lot area', 'Frontage', 'Title', 'Monthly rent', 'Agreement type'])
    expect(labels({ ...full, form: 'house' })).toEqual(['Lot area'])
    expect(labels(full)).toEqual([])
  })
  it('asks a condo for its unit number only in a subdivision', () => {
    expect(labels({ ...full, form: 'condo', details: null })).toEqual(['Unit number'])
    expect(labels({ ...full, form: 'condo', details: null, kind: 'Zone', hasBarangay: true })).toEqual([])
    expect(labels({ ...full, form: 'condo', details: null, kind: null, hasPlace: false })).toEqual(['Subdivision or area'])
  })
  it('leaves out what an imported listing may skip', () => {
    expect(labels({ ...full, details: null, agreementType: null, imported: true })).toEqual([])
    expect(labels({ ...full, kind: 'Zone', hasBarangay: true, details: null, agreementType: null, imported: true })).toEqual([])
  })
  it('names a title that is too short, and says each link in full', () => {
    const [n] = publishNeeds({ ...none, ...full, title: ' Lot ' })
    expect([n.label, n.verb, n.aria]).toEqual(['Longer title, at least 5 letters', 'Fix', 'Fix the title'])
    const by = Object.fromEntries(publishNeeds({ ...none, form: null }).map((x) => [x.label, [x.verb, x.aria]]))
    expect(by['Asking price']).toEqual(['Add', 'Add asking price'])
    expect(by['Agreement type']).toEqual(['Choose', 'Choose agreement type'])
    expect(by['Property type']).toEqual(['Choose', 'Choose property type'])
    expect(by['Subdivision or area']).toEqual(['Choose', 'Choose subdivision or area'])
    expect(publishNeeds({ ...none, hasPlace: true, kind: 'Zone' }).find((x) => x.label === 'Barangay')?.verb).toBe('Choose')
  })
  it('one missing thing under a step’s name uses its own verb', () => {
    expect(stepNeedText(publishNeeds({ ...none, ...full, agreementType: null }))).toBe('Choose agreement type')
    expect(stepNeedText(publishNeeds({ ...none, ...full, title: 'Lot' }))).toBe('Fix the title')
    expect(stepNoteItems(publishNeeds({ ...none, ...full, title: 'Lot' }))).toEqual(['make the title longer'])
  })
  it('says a listing from Respacio can be published without block and lot', () => {
    expect(detailsLabel('Subdivision', 'lot', true).label).toBe('Block and lot, optional')
    expect(detailsLabel('Subdivision', 'condo', true).label).toBe('Unit number, optional')
    expect(detailsLabel('Zone', 'lot', true).label).toBe('Street address, optional')
  })
})

describe('needList reads the form (A4)', () => {
  const f = (o: Partial<LForm> = {}): LForm => ({ ...blankForm(1), ...o })
  const ctx = (o: Partial<FormCtx> = {}): FormCtx => ({ info: LOT, kind: 'Subdivision', soft: false, imported: false, past: false, ...o })
  it('gives the same list as a saved draft with the same values', () => {
    const got = needList(f({ placeId: 3, details: ' ', area: '1,200' }), ctx()).map((n) => n.label)
    expect(got).toEqual(labels({ kind: 'Subdivision', hasPlace: true, details: ' ', area: 1200 }))
    expect(got).toEqual(['Map pin', 'Block and lot', 'Title', 'Asking price', 'Agreement type'])
  })
  it('a sold listing with a closed deal is not asked for the agreement type', () => {
    expect(needList(f({ placeId: 3 }), ctx({ past: true })).map((n) => n.label)).not.toContain('Agreement type')
  })
})

describe('what publishing checks (A3)', () => {
  const ok: ListingInput = {
    soft: false, imported: false, past: false, agreementType: 'Exclusive', mode: 'Sale', form: 'lot', pin: '8.48930, 124.66200', placeId: 10, kind: 'Subdivision', barangayId: null,
    details: 'B5 L6', area: '300', lotArea: '', frontage: '', price: '9,000,000', dateListedByHand: false, dateListed: '', title: 'Ridge-view lot',
    yearBuilt: '', floorLevel: '', agreementSignedOn: '', agreementEndsOn: '', commissionType: null, commissionValue: '',
    phoneCountry: 'PH', phone: '', email: '', socialPlatform: 'Facebook', social: '', videoUrl: '', tourUrl: '', today: '2026-11-28',
  }
  const c = (o: Partial<ListingInput>) => checkListing({ ...ok, ...o })
  it('asks for the agreement type; a draft, a sold listing and an imported one never', () => {
    expect(c({ agreementType: null })).toEqual({ field: 'agreementType', message: 'Choose the agreement type, Exclusive or Non-exclusive.' })
    expect(c({ agreementType: null, soft: true })).toBeNull()
    expect(c({ agreementType: null, past: true })).toBeNull()
    expect(c({ agreementType: null, imported: true })).toBeNull()
  })
  it('an Exclusive agreement without an end date passes', () => {
    expect(c({ agreementType: 'Exclusive', agreementEndsOn: '' })).toBeNull()
  })
  it('an imported listing passes without block and lot, unit number or frontage, and still needs the rest', () => {
    expect(c({ imported: true, details: '' })).toBeNull()
    expect(c({ imported: true, details: '', form: 'condo' })).toBeNull()
    expect(c({ imported: true, details: '', kind: 'Zone', barangayId: 5 })).toBeNull()
    expect(c({ imported: true, title: '' })?.field).toBe('title')
    expect(c({ imported: true, kind: 'Zone', barangayId: null })?.field).toBe('barangayId')
  })
})

describe('needs attention (A2, A3)', () => {
  const facts = (o: Partial<ListingFacts> = {}): ListingFacts => ({
    id: 1, code: 'ZTP1001', status: 'Active', mode: 'Sale', placeId: 10, phaseId: null, propertyKey: 'b5l6', type: LOT, kind: 'Subdivision', details: 'B5 L6',
    area: 300, lotArea: null, frontage: null, lat: 8.48, lng: 124.66, title: 'Ridge-view lot', description: null, price: 9_000_000, prevPrice: null, priceChangedOn: null,
    dateListed: '2026-11-01', createdOn: '2026-11-25', reservedOn: null, closedPrice: null, closedOn: null, offOn: null,
    agreementType: 'Non-exclusive', agreementEndsOn: null, compsDealRemoved: false, photoCount: 3, hasAgreement: true, imported: false, webExact: false,
    periods: [{ startedOn: '2026-11-01', endedOn: null }], ...o,
  })
  const all = (o: Partial<ListingFacts>) => needsAttention(facts(o), '2026-11-28')
  const texts = (o: Partial<ListingFacts>) => all(o).map((a) => a.text)
  it('names what an imported listing went live without', () => {
    expect(texts({ imported: true, details: null, agreementType: null })).toEqual(['No block and lot, agreement type'])
    expect(texts({ imported: true, details: null, type: { form: 'condo', category: 'Residential' } })).toEqual(['No unit number'])
    expect(texts({ imported: true, details: null, kind: 'Zone' })).toEqual(['No frontage'])
    expect(all({ imported: true, details: null })[0].fix).toEqual({ step: 2, field: 'details' })
  })
  it('says it on an imported draft too, and adds nothing to a draft typed in the app', () => {
    const draft: Partial<ListingFacts> = { status: 'Draft', dateListed: null, periods: [], details: null, agreementType: null }
    expect(texts({ ...draft, imported: true })).toEqual(['No block and lot, agreement type'])
    expect(texts(draft)).toEqual([])
  })
  it('a live listing typed in the app says when it has no agreement type', () => {
    expect(texts({ agreementType: null })).toEqual(['No agreement type'])
    expect(all({ agreementType: null })[0].fix).toEqual({ step: 6, field: 'agreementType' })
  })
  it('says when the title or description may give away the spot, with its own link', () => {
    const a = all({ title: 'Corner lot, Blk 12 Lot 3', description: 'At 15-A Mango Street' })
    expect(a.map((x) => [x.text, x.action, x.fix])).toEqual([
      ['Title may give away the exact location', 'Edit title', { step: 4, field: 'title' }],
      ['Description may give away the exact location', 'Edit description', { step: 4, field: 'description' }],
    ])
    expect(texts({ title: 'Corner lot, Blk 12 Lot 3', webExact: true })).toEqual([])
    expect(texts({ title: 'Corner lot, Blk 12 Lot 3', status: 'Off' })).toEqual([])
  })
})
