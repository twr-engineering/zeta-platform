/**
 * Where the website shows a listing (issue #120 part A1): a circle of 300 m with the property
 * somewhere inside, or the exact pin. The circle's center is the pin moved by a distance and
 * direction that the database picks once per listing (`comps_listings_web_move`), so the circles
 * of repeated loads cannot be averaged back to the property. Pure.
 */
export const WEB_RADIUS_M = 300
const NEAREST_M = 104
const FARTHEST_M = 240

/** Metres [east, north]. */
export type WebMove = readonly [number, number]
type LatLng = { lat: number; lng: number }

/** The circle's center for a pin and its move. */
export function webCenter(pin: LatLng, [east, north]: WebMove): LatLng {
  return { lat: pin.lat + north / 110_574, lng: pin.lng + east / (111_320 * Math.cos((pin.lat * Math.PI) / 180)) }
}

/**
 * A move like the ones the database picks, evenly spread over the ring. Only for the form's
 * preview of a listing that is not saved yet: it is never sent or saved.
 */
export function exampleMove(): WebMove {
  const a = Math.random() * 2 * Math.PI
  const d = Math.sqrt(NEAREST_M ** 2 + Math.random() * (FARTHEST_M ** 2 - NEAREST_M ** 2))
  return [Math.round(d * Math.cos(a)), Math.round(d * Math.sin(a))]
}

export const webWord = (exact: boolean) => (exact ? 'Exact spot' : 'Area only')
