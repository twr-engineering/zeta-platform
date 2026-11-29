import { describe, expect, it } from 'vitest'

import type { CityJSON, LocationJSON } from '@/lib/data'
import { compsDeals, compsPlaceIds, placeGroups } from '@/lib/pool'

import { fixtureDeals } from './fixture-deals'

const city = (id: number, name: string, usedForComps: boolean, sortOrder: number): CityJSON =>
  ({ id, name, usedForComps, inForms: true, sortOrder, psgcCode: String(id), province: '', region: '', retired: false, version: 1, barangays: [] }) as CityJSON
const place = (id: number, name: string, cityId: number, kind: 'Subdivision' | 'Zone' = 'Subdivision') =>
  ({ id, name, cityId, kind, hidden: false }) as LocationJSON

describe('the comps pool (CD-001)', () => {
  const cities = [city(1, 'Cagayan de Oro City', true, 1), city(2, 'Iligan City', false, 2)]
  const places = [place(1, 'Xavier Estates', 1), place(2, 'Iligan Heights', 2), place(3, 'Uptown', 1, 'Zone')]

  it('keeps deals in cities used for comps and legacy names; leaves out a city turned off', () => {
    const ids = compsPlaceIds(cities, places)
    expect([...ids]).toEqual([1, 3])
    const deals = fixtureDeals().slice(0, 3)
    const at = (i: number, loc: { id: number | null; name: string }) => ({ ...deals[i], location: { ...loc, kind: '' as const } })
    const pool = compsDeals([at(0, { id: 1, name: 'Xavier Estates' }), at(1, { id: 2, name: 'Iligan Heights' }), at(2, { id: null, name: 'Old Road' })], ids)
    expect(pool.map((d) => d.location.name)).toEqual(['Xavier Estates', 'Old Road'])
  })

  it('groups places per city, naming the city only when there are several', () => {
    expect(placeGroups([places[0], places[2]], cities).map((g) => g.label)).toEqual(['Subdivisions and projects', 'Areas outside subdivisions'])
    expect(placeGroups(places, cities).map((g) => g.label)).toEqual([
      'Cagayan de Oro City: Subdivisions and projects',
      'Cagayan de Oro City: Areas outside subdivisions',
      'Iligan City: Subdivisions and projects',
    ])
  })
})
