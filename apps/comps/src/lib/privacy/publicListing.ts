/**
 * `publicListing` (v2 PRD 01 §7.3, SEC-012, SEC-013): the only way a listing becomes public. It
 * picks the public fields by name (an allow-list), sends no price when Price upon request is on,
 * sends a circle in place of the pin unless the listing shows its exact spot, and never includes the property details, the seller,
 * the agreement, documents, notes, History or who made it. Pure, with its own test.
 */
import { WEB_RADIUS_M, webCenter, type WebMove } from '../listings/website'
import type { Form, Kind } from '../settings'

/** What the feed knows about one listing row before it goes out. */
export type FeedSource = {
  code: string
  mode: 'Sale' | 'Rent'
  status: string
  place: { name: string; kind: Kind }
  phase: string | null
  barangay: string | null
  city: string
  type: { name: string; form: Form; category: string }
  area: number | null
  lotArea: number | null
  frontage: number | null
  beds: number | null
  baths: number | null
  parking: number | null
  parkingIncluded: string | null
  storeys: number | null
  floorLevel: number | null
  condition: string | null
  yearBuilt: number | null
  furnishing: string | null
  corner: boolean
  ridgeView: boolean
  terrain: string | null
  title: string | null
  description: string | null
  videoUrl: string | null
  tourUrl: string | null
  dateListed: string | null
  price: number | null
  priceHidden: boolean
  lat: number | null
  lng: number | null
  webExact: boolean
  webMove: WebMove | null
  photos: { w400: string; w1200: string; w2000: string }[]
}

/** The public fields, in order (01 §7.3). The test compares the output keys with this list. */
export const PUBLIC_KEYS = [
  'code', 'mode', 'status', 'place', 'phase', 'barangay', 'city', 'type', 'area', 'lotArea', 'frontage', 'beds', 'baths', 'parking',
  'parkingIncluded', 'storeys', 'floorLevel', 'condition', 'yearBuilt', 'furnishing', 'corner', 'ridgeView', 'terrain', 'title',
  'description', 'videoUrl', 'tourUrl', 'dateListed', 'price', 'priceHidden', 'pricePerSqm', 'lat', 'lng',
  'locationExact', 'locationRadiusM', 'photos', 'publicUrl',
] as const

const round5 = (n: number) => Math.round(n * 1e5) / 1e5

/**
 * What the public gets of the location (issue #120 A1). Without a pin, or without the saved move of
 * an area-only listing, nothing: a listing never falls back to its real pin.
 */
function publicLocation(s: Pick<FeedSource, 'lat' | 'lng' | 'webExact' | 'webMove'>) {
  const pin = s.lat !== null && s.lng !== null ? { lat: s.lat, lng: s.lng } : null
  const at = !pin ? null : s.webExact ? pin : s.webMove ? webCenter(pin, s.webMove) : null
  if (!at) return { lat: null, lng: null, locationExact: false, locationRadiusM: null }
  return { lat: round5(at.lat), lng: round5(at.lng), locationExact: s.webExact, locationRadiusM: s.webExact ? null : WEB_RADIUS_M }
}

export function publicListing(s: FeedSource, listingUrl: (code: string) => string) {
  const hidden = s.priceHidden
  const price = hidden ? null : s.price
  return {
    code: s.code,
    mode: s.mode,
    status: s.status === 'Reserved' ? 'Reserved' : 'Active',
    place: { name: s.place.name, kind: s.place.kind },
    phase: s.phase,
    barangay: s.barangay,
    city: s.city,
    type: { name: s.type.name, form: s.type.form, category: s.type.category },
    area: s.area,
    lotArea: s.lotArea,
    frontage: s.frontage,
    beds: s.beds,
    baths: s.baths,
    parking: s.parking,
    parkingIncluded: s.parkingIncluded,
    storeys: s.storeys,
    floorLevel: s.floorLevel,
    condition: s.condition,
    yearBuilt: s.yearBuilt,
    furnishing: s.furnishing,
    corner: s.corner,
    ridgeView: s.ridgeView,
    terrain: s.terrain,
    title: s.title,
    description: s.description,
    videoUrl: s.videoUrl,
    tourUrl: s.tourUrl,
    dateListed: s.dateListed,
    price,
    priceHidden: hidden,
    pricePerSqm: price && s.area ? Math.round(price / s.area) : null,
    ...publicLocation(s),
    photos: s.photos.map((p) => ({ w400: p.w400, w1200: p.w1200, w2000: p.w2000 })),
    publicUrl: listingUrl(s.code),
  }
}
export type PublicListing = ReturnType<typeof publicListing>
