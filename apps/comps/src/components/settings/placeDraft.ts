import type { CityJSON, LocationJSON } from '@/lib/data'
import { cleanName, splitPhases, type Kind, type PlaceInput } from '@/lib/settings'

/** What the place dialog holds while open (v2 part 06f §5, §5.1). */
export type PlaceDraft = {
  name: string
  kind: Kind
  center: string
  cityId: string
  barangayId: string
  /** Add: the one-per-line box. Edit: "Add more, one per line". */
  phasesText: string
  /** Edit: saved phases by id, their (possibly renamed) text, and which ones were removed. */
  renames: Record<number, string>
  removed: number[]
}

const num = (s: string) => (/^\d+$/.test(s) ? Number(s) : null)

export const livePhases = (l: LocationJSON | null) => (l ? l.phases.filter((p) => !p.removed) : [])

/** The rules' view of the draft: kind Area never carries a barangay. */
export function placeInput(d: PlaceDraft): PlaceInput {
  return {
    name: d.name,
    center: d.center,
    kind: d.kind,
    cityId: num(d.cityId),
    barangayId: d.kind === 'Zone' ? null : num(d.barangayId),
    phases: [...splitPhases(d.phasesText), ...Object.entries(d.renames).filter(([id]) => !d.removed.includes(Number(id))).map(([, n]) => n)],
  }
}

/** The request body: POST /api/places for an add, PATCH /api/places/{id} for an edit (v2 part 03 §11). */
export function placeBody(d: PlaceDraft, editing: LocationJSON | null) {
  const p = placeInput(d)
  const name = cleanName(d.name)
  if (!editing) return { name, kind: d.kind, cityId: p.cityId, barangayId: p.barangayId, center: d.center, phases: splitPhases(d.phasesText) }
  const live = livePhases(editing)
  return {
    version: editing.version,
    changes: { name, kind: d.kind, cityId: p.cityId, barangayId: p.barangayId, center: d.center },
    phases: {
      add: splitPhases(d.phasesText),
      rename: live.filter((x) => !d.removed.includes(x.id) && d.renames[x.id] !== undefined && cleanName(d.renames[x.id]) !== x.name).map((x) => ({ id: x.id, name: d.renames[x.id] })),
      remove: d.removed,
    },
  }
}

/** Add: the default city is the nearest place's (from a form with a pin), else Cagayan de Oro City, else the first in forms. */
export function defaultCity(cities: CityJSON[], nearestCityId: number | null): string {
  const shown = cities.filter((c) => c.inForms)
  const pick = shown.find((c) => c.id === nearestCityId) ?? shown.find((c) => c.name === 'Cagayan de Oro City') ?? shown[0]
  return pick ? String(pick.id) : ''
}
