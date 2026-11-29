/**
 * The comps pool (v2 part 02 always-true rule 3, CD-001, MR-007, CMA-013): only deals whose place
 * is in a city used for comps count on Closed deals, Market rates and the CMA. A deal saved under
 * a place name no longer in Settings (legacy) still counts. A deal whose city is turned off is
 * kept and counts again when the city is turned back on.
 */
import type { CityJSON, DealJSON, LocationJSON } from './data'

/** Ids of the places in cities used for comps (hidden places too). */
export function compsPlaceIds(cities: CityJSON[], locations: LocationJSON[]): Set<number> {
  const on = new Set(cities.filter((c) => c.usedForComps).map((c) => c.id))
  return new Set(locations.filter((l) => on.has(l.cityId)).map((l) => l.id))
}

export function compsDeals(deals: DealJSON[], places: Set<number>): DealJSON[] {
  return deals.filter((d) => d.location.id === null || places.has(d.location.id))
}

let cache: { deals: DealJSON[]; locations: LocationJSON[]; cities: CityJSON[]; places: Set<number>; out: DealJSON[] } | null = null

/** Memoized on the three store arrays, so every screen shares one filtered array (stable identity). */
export function compsPool(deals: DealJSON[], locations: LocationJSON[], cities: CityJSON[]) {
  if (cache && cache.deals === deals && cache.locations === locations && cache.cities === cities) return cache
  const places = compsPlaceIds(cities, locations)
  cache = { deals, locations, cities, places, out: compsDeals(deals, places) }
  return cache
}

export type PlaceGroup = { key: string; label: string; places: LocationJSON[] }

/**
 * Places grouped as in the forms (v2 05 §6.4): per city (Settings order), Subdivisions then
 * Areas. The city name leads each label only when more than one city is listed.
 */
export function placeGroups(places: LocationJSON[], cities: CityJSON[]): PlaceGroup[] {
  const order = [...cities].sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name))
  const used = order.filter((c) => places.some((p) => p.cityId === c.id))
  const many = used.length > 1
  return used.flatMap((c) =>
    (['Subdivision', 'Zone'] as const).flatMap((k) => {
      const ls = places.filter((p) => p.cityId === c.id && p.kind === k)
      const label = k === 'Subdivision' ? 'Subdivisions and projects' : 'Areas outside subdivisions'
      return ls.length ? [{ key: `${c.id}-${k}`, label: many ? `${c.name}: ${label}` : label, places: ls }] : []
    }),
  )
}
