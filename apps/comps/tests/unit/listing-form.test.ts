import { describe, expect, it } from 'vitest'

import {
  blankForm,
  changedBody,
  counterCanUp,
  counterStep,
  counterText,
  detailsLabel,
  formBody,
  needList,
  phaseHint,
  softListing,
  stepDone,
  stepNeedText,
  suggestPlace,
  typeTiles,
  type LForm,
} from '@/lib/listings/form'

import { FIXTURE_TYPES } from './fixture-deals'

// v2 PRD 06b, 04 §12, §13, §16: the listing form's rules.
const LOT = { form: 'lot', category: 'Residential' } as const
const HOUSE = { form: 'house', category: 'Residential' } as const
const CONDO = { form: 'condo', category: 'Residential' } as const
const f = (o: Partial<LForm> = {}): LForm => ({ ...blankForm(1), ...o })
// Flat distance in metres for tests: 1e-5 degrees = 1 m.
const dist = (a: { lat: number; lng: number }, b: { lat: number; lng: number }) => Math.hypot(a.lat - b.lat, a.lng - b.lng) * 1e5

describe('needList (06b §10.1)', () => {
  it('lists the must-haves in step order', () => {
    expect(needList(f({ placeId: 3 }), { info: LOT, kind: 'Subdivision', soft: false, imported: false, past: false }).map((n) => n.label)).toEqual(['Map pin', 'Block and lot', 'Lot area', 'Title', 'Asking price', 'Agreement type'])
  })
  it('an Area needs a barangay, a lot there its frontage; houses their lot area; condos a unit number', () => {
    expect(needList(f({ mode: 'Rent', placeId: 3 }), { info: LOT, kind: 'Zone', soft: false, imported: false, past: false }).map((n) => n.label)).toEqual(['Map pin', 'Barangay', 'Lot area', 'Frontage', 'Title', 'Monthly rent', 'Agreement type'])
    expect(needList(f(), { info: HOUSE, kind: 'Subdivision', soft: false, imported: false, past: false }).map((n) => n.label)).toContain('Lot area')
    expect(needList(f({ placeId: 3 }), { info: CONDO, kind: 'Subdivision', soft: false, imported: false, past: false }).map((n) => n.label)).toContain('Unit number')
  })
  it('a soft save needs nothing (sold or off market without a live deal)', () => {
    expect(needList(f(), { info: LOT, kind: 'Subdivision', soft: true, imported: false, past: false })).toEqual([])
    expect(softListing('Closed', false)).toBe(true)
    expect(softListing('Closed', true)).toBe(false)
    expect(softListing('Draft', false)).toBe(false)
  })
  it('names what a step needs (06b §2)', () => {
    const n = needList(f(), { info: LOT, kind: null, soft: false, imported: false, past: false })
    expect(stepNeedText(n.slice(0, 3))).toBe('Add map pin, subdivision or area and 1 more')
    expect(stepNeedText(n.slice(0, 2))).toBe('Add map pin and subdivision or area')
  })
})

describe('stepDone (06b §2)', () => {
  it('ticks each step by its rule', () => {
    const d = stepDone(f({ pin: '8.4, 124.6', placeId: 3, details: 'B1 L2', area: '300', title: 'A lot here', price: '5,000,000', agreementType: 'Exclusive' }), { info: LOT, kind: 'Subdivision', soft: false, imported: false, past: false }, { photos: 0, agreementFiles: 1 })
    expect(d).toEqual({ 1: true, 2: true, 3: true, 4: false, 5: true, 6: true, 7: false })
  })
})

describe('body and changes (06b §11)', () => {
  it('sends nulls for empty fields and only fixed commissions for rentals', () => {
    const b = formBody(f({ mode: 'Rent', commissionType: 'Rate', commissionValue: '35,000' }))
    expect(b.commissionType).toBe('Fixed')
    expect(b.propertyDetails).toBeNull()
    expect(formBody(f()).commissionType).toBeNull()
  })
  it('a PATCH carries only the changed keys', () => {
    const a = f({ price: '9,000,000' })
    expect(changedBody({ ...a, price: '8,500,000' }, a)).toEqual({ price: '8,500,000' })
    expect(changedBody({ ...a, hint: 'x' }, a)).toEqual({})
  })
})

describe('counters (04 §13)', () => {
  it('steps through Studio and None, and stops at the top', () => {
    expect(counterStep('beds', null, 1, true)).toBe(1)
    expect(counterStep('beds', 1, -1, true)).toBe(0)
    expect(counterStep('beds', 1, -1, false)).toBeNull()
    expect(counterStep('beds', 0, -1, true)).toBeNull()
    expect(counterStep('parking', 3, 1, false)).toBe(3)
    expect(counterCanUp('parking', 3)).toBe(false)
  })
  it('a saved count above the top shows as the top and keeps its number', () => {
    expect(counterText('beds', 7, false)).toBe('5+')
    expect(counterStep('beds', 7, 1, false)).toBe(7)
    expect(counterStep('beds', 7, -1, false)).toBe(4)
    expect(counterText('beds', null, false)).toBe('Not set')
    expect(counterText('parking', 0, false)).toBe('None')
  })
})

describe('pin suggestion and phase hint (04 §12, LF-010 to LF-013)', () => {
  const places = [
    { id: 1, lat: 8.47, lng: 124.65, hidden: false },
    { id: 2, lat: 8.5, lng: 124.7, hidden: false },
  ]
  it('within 500 m picks with a plain hint; 500 m to 1,500 m with an amber one; further clears', () => {
    expect(suggestPlace({ lat: 8.4702, lng: 124.6501 }, places, null, dist)).toEqual({ placeId: 1, hint: 'suggested from the pin, change it if wrong', warn: false })
    expect(suggestPlace({ lat: 8.482, lng: 124.65 }, places, null, dist)).toEqual({ placeId: 1, hint: 'nearest saved place is 1.2 km away, check it is right', warn: true })
    expect(suggestPlace({ lat: 8.3, lng: 124.65 }, places, null, dist).placeId).toBeNull()
  })
  it('a place picked by hand stays; a far pin gets the check', () => {
    expect(suggestPlace({ lat: 8.4702, lng: 124.6501 }, places, 2, dist).placeId).toBeUndefined()
    expect(suggestPlace({ lat: 8.4, lng: 124.65 }, places, 1, dist).hint).toBe('the pin is 7.0 km from its map center, check the pin')
  })
  it('names a phase holding 65% of the weight nearby', () => {
    const peers = [
      { phaseId: 10, lat: 8.47, lng: 124.65 },
      { phaseId: 10, lat: 8.4701, lng: 124.65 },
      { phaseId: 11, lat: 8.4712, lng: 124.65 },
    ]
    expect(phaseHint({ lat: 8.47, lng: 124.65 }, peers, [{ id: 10, name: 'Phase 1' }, { id: 11, name: 'Phase 2' }], dist)?.text).toBe('Listings near this pin are in Phase 1.')
  })
})

describe('type tiles and labels (04 §16, 06b §5)', () => {
  it('shows every shown type up to 9', () => {
    const { tiles, more } = typeTiles(FIXTURE_TYPES, null)
    expect(tiles.length + more.length).toBe(FIXTURE_TYPES.filter((t) => !t.hidden).length)
  })
  it('labels the property details box by place kind and form', () => {
    expect(detailsLabel('Zone', 'lot').label).toBe('Street address, optional')
    expect(detailsLabel('Subdivision', 'condo').label).toBe('Unit number')
    expect(detailsLabel('Subdivision', 'lot')).toEqual({ label: 'Block and lot', placeholder: 'Such as B22 L27' })
  })
})
