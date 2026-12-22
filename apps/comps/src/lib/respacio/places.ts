/**
 * Respacio places → Comps places. `suggestPlaces` drafts the list a person checks; `ensurePlaces`
 * makes what the checked list names. A listing with no subdivision goes to one Area per city, with
 * its own barangay.
 */
import { as, createLocation, isFail, relId, type Ctx } from '../data'
import { looseName } from '../psgc'
import { parsePin, pinOk } from '../settings'
import { toCsv, type Row } from './csv'
import { placeKey, type Mapped, type PlaceKey } from './map'

export const PLACE_COLUMNS = ['respacio_city', 'respacio_barangay', 'respacio_complex', 'listings', 'comps_name', 'kind', 'comps_city', 'comps_province', 'comps_barangay', 'pin', 'status', 'check'] as const

/** Respacio and PSGC write the same city and barangay differently ("City of Cebu", "Barangay 1 (Pob.)"). */
const loose = (s: string) => looseName(s.replace(/\(.*?\)/g, ' ').replace(/\b(city of|city|pob\.?|poblacion)\b/gi, ' ') || s)
const tidy = (s: string) => s.replace(/\s+/g, ' ').trim()
const plain = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '')
const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]

export type Source = { mapped: Mapped; province: string; complexPin: string | null }

type City = { id: number; name: string; province: string; inForms: boolean; version: number }
async function loadPlaces(ctx: Ctx) {
  const all = { depth: 0, pagination: false, ...as(ctx) } as const
  const [c, b, p] = await Promise.all([
    ctx.payload.find({ collection: 'comps-cities', ...all }),
    ctx.payload.find({ collection: 'comps-barangays', ...all }),
    ctx.payload.find({ collection: 'comps-locations', ...all }),
  ])
  const cities: City[] = c.docs.map((x) => ({ id: x.id, name: x.name, province: String((x as { province?: unknown }).province ?? ''), inForms: !!x.inForms, version: x.version ?? 1 }))
  const barangays = b.docs.map((x) => ({ id: x.id, name: x.name, city: relId(x.city)! }))
  const places = p.docs.map((x) => ({ id: x.id, name: x.name, kind: x.kind as 'Subdivision' | 'Zone', city: relId(x.city)!, barangay: relId(x.barangay) }))
  return { cities, barangays, places }
}

export async function suggestPlaces(ctx: Ctx, sources: Source[]): Promise<string> {
  const { cities, barangays, places } = await loadPlaces(ctx)
  const groups = new Map<string, { key: PlaceKey; province: string; items: Source[] }>()
  for (const s of sources) {
    const k = placeKey(s.mapped.place)
    const g = groups.get(k) ?? { key: s.mapped.place, province: s.province, items: [] }
    g.items.push(s)
    groups.set(k, g)
  }
  const pins = (xs: Source[]) => xs.map((x) => parsePin(x.mapped.values.pin ?? '')).filter((x): x is { lat: number; lng: number } => !!x && pinOk(x))
  const middle = (xs: Source[]) => {
    const ps = pins(xs)
    return ps.length ? `${median(ps.map((p) => p.lat)).toFixed(6)}, ${median(ps.map((p) => p.lng)).toFixed(6)}` : ''
  }
  const rows = [...groups.values()].map(({ key, province, items }) => {
    const check: string[] = []
    const named = cities.filter((c) => loose(c.name) === loose(key.city))
    const inProvince = named.filter((c) => loose(c.province) === loose(province))
    const city = named.length === 1 ? named[0] : inProvince.length === 1 ? inProvince[0] : null
    if (!city) check.push(named.length ? `More than one ${key.city}` : 'City not found')
    const brgys = city && key.barangay ? barangays.filter((b) => b.city === city.id && loose(b.name) === loose(key.barangay)) : []
    if (brgys.length !== 1) check.push(key.barangay ? 'Barangay not matched' : 'No barangay in Respacio')
    const sub = !!key.complex
    const wanted = sub ? tidy(key.complex) : `${city?.name ?? key.city}, outside subdivisions`
    const have = places.find((p) => p.city === city?.id && plain(p.name) === plain(wanted))
    const cityItems = [...groups.values()].filter((g) => g.key.city === key.city).flatMap((g) => g.items)
    const sameComplex = sub ? cityItems.filter((x) => plain(x.mapped.place.complex) === plain(key.complex)) : cityItems
    const own = sub ? sameComplex.map((x) => x.complexPin).find((x) => x) : null
    const pin = own ?? middle(sameComplex)
    if (!have && !pin) check.push('No pin: add the place’s map pin')
    return {
      respacio_city: key.city, respacio_barangay: key.barangay, respacio_complex: key.complex, listings: items.length,
      comps_name: have?.name ?? wanted, kind: have?.kind ?? (sub ? 'Subdivision' : 'Zone'), comps_city: city?.name ?? '', comps_province: city?.province ?? '', comps_barangay: brgys.length === 1 ? brgys[0].name : '',
      pin, status: have ? 'exists' : 'new', check: check.join('; '),
    }
  })
  rows.sort((a, b) => a.respacio_city.localeCompare(b.respacio_city) || a.comps_name.localeCompare(b.comps_name) || b.listings - a.listings)
  return toCsv([...PLACE_COLUMNS], rows)
}

export type PlaceRef = { placeId: number; barangayId: number | null }
export type Ensured = { refs: Map<string, PlaceRef>; made: string[]; problems: { place: string; problem: string }[] }

/** Makes the places the checked list names and are not there yet. `apply` false only reports. */
export async function ensurePlaces(ctx: Ctx, rows: Row[], apply: boolean): Promise<Ensured> {
  const { cities, barangays, places } = await loadPlaces(ctx)
  const out: Ensured = { refs: new Map(), made: [], problems: [] }
  // The row with the most listings decides a place's own barangay when Respacio disagrees with itself.
  for (const r of [...rows].sort((a, b) => Number(b.listings) - Number(a.listings))) {
    const label = `${r.comps_name} (${r.comps_city || r.respacio_city})`
    const problem = (text: string) => out.problems.push({ place: label, problem: text })
    const found = cities.filter((c) => c.name === r.comps_city && c.province === r.comps_province)
    if (found.length !== 1) { problem('City not found: copy its name and province from Settings, Cities'); continue }
    const city = found[0]
    const barangay = barangays.find((b) => b.city === city.id && b.name === r.comps_barangay)?.id ?? null
    let place = places.find((p) => p.city === city.id && plain(p.name) === plain(r.comps_name))
    if (!place) {
      if (!apply) { out.made.push(label); continue }
      if (!city.inForms) {
        await ctx.payload.update({ collection: 'comps-cities', id: city.id, data: { inForms: true }, ...as(ctx) })
        city.inForms = true
      }
      const kind = r.kind === 'Zone' ? 'Zone' : 'Subdivision'
      const res = await createLocation(ctx, { name: r.comps_name, center: r.pin, kind, cityId: city.id, barangayId: kind === 'Zone' ? null : barangay })
      if (isFail(res)) { problem(res.message ?? res.error); continue }
      place = { id: res.location.id, name: res.location.name, kind, city: city.id, barangay }
      places.push(place)
      out.made.push(label)
    }
    out.refs.set(placeKey({ city: r.respacio_city, barangay: r.respacio_barangay, complex: r.respacio_complex }), { placeId: place.id, barangayId: place.kind === 'Zone' ? barangay : null })
  }
  return out
}
