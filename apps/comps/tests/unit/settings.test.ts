import { describe, expect, it } from 'vitest'

import { resolveSeedDate } from '@/lib/seed-dates'
import { CATEGORIES, FORM_COPY, bandOf, checkPlace, checkType, cleanName, defaultIcon, parsePin, pinOk, round6, savedToast, splitPhases, takenName, type PlaceInput } from '@/lib/settings'
import { cityName, looseName } from '@/lib/psgc'

const LIST = [
  { id: 1, name: 'Xavier Estates' },
  { id: 2, name: 'Centrio' },
]

describe('Settings rules (§7.5.5–7.5.6)', () => {
  it('cleans names: trims and collapses inner spaces', () => {
    expect(cleanName('  Alegria    Hills ')).toBe('Alegria Hills')
  })

  it('names the saved entry for a duplicate, ignoring case, but not the row being edited (R17)', () => {
    expect(takenName('xavier estates', LIST)).toBe('Xavier Estates')
    expect(takenName('xavier estates', LIST, 1)).toBe('')
  })

  const place = (p: Partial<PlaceInput>): PlaceInput => ({ name: 'New', center: '8.47 124.65', kind: 'Subdivision', cityId: 1, barangayId: 7, phases: [], ...p })

  it('checks a place in order: name, duplicate, center, city, barangay, phase length (v2 part 04 §8.5)', () => {
    expect(checkPlace(place({ name: 'X', center: '' }), LIST)?.message).toBe('Enter the name of the subdivision or area.')
    expect(checkPlace(place({ name: 'CENTRIO', center: '' }), LIST)?.message).toBe('Centrio is already on the list.')
    expect(checkPlace(place({ center: '124.65, 8.47', cityId: null }), LIST)).toEqual({
      field: 'center',
      message: 'Enter a map center inside the Philippines, for example 8.47000, 124.65000.',
    })
    expect(checkPlace(place({ cityId: null, barangayId: null }), LIST)?.message).toBe('Choose the city.')
    // SET-007
    expect(checkPlace(place({ barangayId: null }), LIST)?.message).toBe('Choose the barangay the subdivision is in. If it spans two, pick the main one.')
    expect(checkPlace(place({ kind: 'Zone', barangayId: null }), LIST)).toBeNull()
    // SET-008: 31 refused, 30 accepted.
    expect(checkPlace(place({ phases: ['x'.repeat(31)] }), LIST)?.message).toBe('Keep each phase or tower name under 30 characters.')
    expect(checkPlace(place({ phases: ['x'.repeat(30)] }), LIST)).toBeNull()
    expect(checkPlace(place({ center: '10.3305, 123.906' }), LIST)).toBeNull()
    expect(checkType({ name: ' ' }, LIST)?.message).toBe('Enter the name of the property type.')
  })

  it('splits the phases box: one per line, cleaned, the same name in other capitals once', () => {
    expect(splitPhases('Phase 1A\n  phase   1a \n\nPhase  2\r\nTower 1')).toEqual(['Phase 1A', 'Phase 2', 'Tower 1'])
    expect(splitPhases('')).toEqual([])
  })

  it('parses pins, Google degrees too, and checks the Philippines bounds inclusively (v2 part 04 §10.1)', () => {
    expect(parsePin('8.48930, 124.66200')).toEqual({ lat: 8.4893, lng: 124.662 })
    expect(parsePin('(8.4893, 124.6620)')).toEqual({ lat: 8.4893, lng: 124.662 })
    expect(parsePin('see 8.4 124.7 here')).toEqual({ lat: 8.4, lng: 124.7 })
    expect(parsePin(`8°29'21.5"N 124°39'43.2"E`)).toEqual({ lat: 8.48931, lng: 124.662 })
    expect(parsePin('nowhere')).toBeNull()
    expect(pinOk(parsePin('124.662, 8.4893'))).toBe(false)
    expect(pinOk({ lat: 4.4, lng: 116.0 })).toBe(true)
    expect(pinOk({ lat: 21.3, lng: 127.0 })).toBe(true)
    expect(pinOk({ lat: 21.31, lng: 124.6 })).toBe(false)
    expect(pinOk({ lat: 10, lng: 115.99 })).toBe(false)
    expect(round6(8.4712345678)).toBe(8.471235)
  })

  it('writes one toast per save; a rename always reads "{old} renamed to {new}" (v2 part 06f §5)', () => {
    expect(savedToast(null, 'Alegria Hills')).toBe('Alegria Hills added')
    expect(savedToast('Centrio', 'Centrio')).toBe('Centrio updated')
    expect(savedToast('Xavier Estates', 'Xavier Estates Uptown')).toBe('Xavier Estates renamed to Xavier Estates Uptown')
  })

  it('picks the default type icon from the category and form (v2 part 04 §11, SET-011)', () => {
    expect(defaultIcon('Residential', 'condo')).toBe('condo')
    expect(defaultIcon('Agricultural', 'condo')).toBe('condo')
    expect([defaultIcon('Residential', 'lot'), defaultIcon('Commercial', 'lot'), defaultIcon('Industrial', 'lot'), defaultIcon('Agricultural', 'lot')]).toEqual(['lot', 'store', 'factory', 'farm'])
    expect([defaultIcon('Residential', 'house'), defaultIcon('Commercial', 'house'), defaultIcon('Industrial', 'house'), defaultIcon('Agricultural', 'house')]).toEqual([
      'house',
      'office',
      'warehouse',
      'farm',
    ])
  })

  it('names PSGC cities the way the team does, and matches barangay names loosely', () => {
    expect(cityName('City of Cagayan De Oro')).toBe('Cagayan de Oro City')
    expect(cityName('City of Lapu-Lapu')).toBe('Lapu-Lapu City')
    expect(cityName('Opol')).toBe('Opol')
    expect(looseName('Canito-an')).toBe(looseName('Canitoan'))
    expect(looseName('Lahug (Pob.)')).toBe(looseName('Lahug'))
  })

  it('offers exactly the four categories, and no unit card for Agricultural (SET-008)', () => {
    expect(CATEGORIES).toEqual(['Residential', 'Commercial', 'Industrial', 'Agricultural'])
    expect(FORM_COPY.Agricultural.condo).toBeNull()
  })

  it('bands the price-basis area (§8.5)', () => {
    expect([bandOf(299), bandOf(300), bandOf(1000), bandOf(1001)]).toEqual(['u', 'm', 'm', 'o'])
  })
})

describe('seed dates (Appendix D.3)', () => {
  // 4 Nov 2026 in Manila: the current quarter starts 1 Oct 2026.
  const now = new Date('2026-11-04T03:00:00Z')
  it('resolves quarter-relative, fixed and today dates', () => {
    expect(resolveSeedDate({ q: 0, day: 1 }, now)).toBe('2026-10-01')
    expect(resolveSeedDate({ q: 1, day: 10 }, now)).toBe('2026-07-10')
    expect(resolveSeedDate({ q: 4, day: 1 }, now)).toBe('2025-10-01')
    expect(resolveSeedDate({ q: 10, day: 40 }, now)).toBe('2024-05-10')
    expect(resolveSeedDate({ abs: '2000-01-01' }, now)).toBe('2000-01-01')
    expect(resolveSeedDate({ today: true }, new Date('2026-11-04T17:00:00Z'))).toBe('2026-11-05') // Manila is UTC+8
  })

  it('never gives a date after today, early in a quarter (the app refuses a future date sold)', () => {
    const early = new Date('2027-01-02T04:00:00Z')
    expect(resolveSeedDate({ q: 0, day: 25 }, early)).toBe('2027-01-02')
    expect(resolveSeedDate({ q: 0, day: 1 }, early)).toBe('2027-01-01')
    expect(resolveSeedDate({ q: 1, day: 25 }, early)).toBe('2026-10-25')
    expect(resolveSeedDate({ q: 0, day: 25 }, new Date('2027-01-24T17:00:00Z'))).toBe('2027-01-25') // already the 25th in Manila
  })
})
