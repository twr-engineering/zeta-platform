/**
 * A Respacio listing (as the website's sync stored it) as Comps listing input. Pure. Nothing is
 * guessed: what Respacio does not say, or says wrongly, is left empty and named in `notes`.
 */
import type { ListingBody } from '../data-listings'
import { parsePin, pinOk } from '../settings'

type Bag = Record<string, unknown>
export type CrmPayload = { list?: Bag; view?: Bag & { property_details?: Bag[] } }

/** The fields a later run compares and updates. The rest of a listing is the team's only. */
export const SYNC_KEYS = [
  'mode', 'typeId', 'placeId', 'barangayId', 'propertyDetails', 'pin', 'area', 'lotArea', 'beds', 'baths', 'parking', 'storeys', 'floorLevel',
  'yearBuilt', 'title', 'description', 'videoUrl', 'price',
] as const
export type SyncKey = (typeof SYNC_KEYS)[number]
export type SyncValues = Record<SyncKey, string | number | null>

export type PlaceKey = { city: string; barangay: string; complex: string }
export type Mapped = {
  ref: string
  typeName: string | null
  place: PlaceKey
  /** Everything but the three ids, which need the database. */
  values: Omit<SyncValues, 'typeId' | 'placeId' | 'barangayId'>
  /** Saved once, on the first import; never compared again. */
  teamNotes: string | null
  notes: string[]
}

/** The point Respacio puts on a listing nobody pinned: the middle of Cagayan de Oro. */
const DEFAULT_PIN = { lat: 8.4822, lng: 124.6472 }

const text = (v: unknown) => (typeof v === 'string' || typeof v === 'number' ? String(v).trim() : '')
const oneLine = (v: unknown) => text(v).replace(/\s+/g, ' ')
const num = (v: unknown): number | null => {
  const n = Number(text(v).replace(/[₱,\s]/g, ''))
  return Number.isFinite(n) && n > 0 ? n : null
}
const whole = (v: unknown, max: number): number | null => {
  const n = num(v)
  return n !== null && Number.isInteger(n) && n <= max ? n : null
}

export const placeKey = (p: PlaceKey) => [p.city, p.barangay, p.complex].map((x) => x.toLowerCase()).join('|')

export function typeNameOf(sub: string, subsub: string): string | null {
  switch (sub) {
    case 'Residential Land': return 'Residential lot'
    case 'House':
    case 'Apartment': return subsub === 'Town House' ? 'Townhouse' : 'House and lot'
    case 'Condominium': return 'Condo unit'
    case 'Condotel': return 'Condotel unit'
    case 'Agricultural': return 'Agricultural lot'
    case 'Industrial': return subsub === 'Land' ? 'Industrial lot' : 'Warehouse'
    case 'Commercial': return subsub === 'Commercial Lot' ? 'Commercial lot' : 'Commercial building'
    case 'Hospitality & Leisure': return 'Commercial building'
    default: return null
  }
}
const LOTS = ['Residential lot', 'Commercial lot', 'Agricultural lot', 'Industrial lot', 'Beach lot']

/** "Blk 12 Lot 3", only when the text names exactly one block and lot. */
export function blockLot(...texts: string[]): string | null {
  const found = new Set<string>()
  for (const t of texts)
    for (const m of t.matchAll(/\b(?:block|blk)\b\.?\s*#?\s*(\d+[a-z]?)\s*[,&/-]?\s*(?:lot|lt)\b\.?\s*#?\s*(\d+[a-z]?)\b(?!\s*(?:sqm|sq|m²|m2))/gi))
      found.add(`Blk ${m[1].toUpperCase()} Lot ${m[2].toUpperCase()}`)
  return found.size === 1 ? [...found][0] : null
}

const cut = (s: string, max: number) => {
  if (s.length <= max) return s
  const head = s.slice(0, max - 1)
  const space = head.lastIndexOf(' ')
  return `${(space > max * 0.6 ? head.slice(0, space) : head).trimEnd()}…`
}

function customField(view: Bag, key: string): string {
  const fields = view.custom_property_fields as Bag | undefined
  const rows = fields && !Array.isArray(fields) ? fields[key] : undefined
  return Array.isArray(rows) ? rows.map((r) => oneLine((r as Bag)?.value)).filter(Boolean).join(', ') : ''
}

export function mapListing(p: CrmPayload): Mapped {
  const v = p.view?.property_details?.[0] ?? {}
  const view = p.view ?? {}
  const notes: string[] = []
  const ref = oneLine(v.reference_no ?? p.list?.reference_no).toUpperCase()

  const typeName = typeNameOf(oneLine(v.property_sub_name), oneLine(v.property_sub_sub_name))
  if (!typeName) notes.push('No property type in Respacio')
  const lot = typeName !== null && LOTS.includes(typeName)
  const condo = typeName === 'Condo unit' || typeName === 'Condotel unit'

  const offer = oneLine(v.property_for)
  if (offer === 'Rent and Sale') notes.push('For rent and for sale in Respacio; imported as for sale')
  const mode = offer === 'Rent' ? 'Rent' : 'Sale'

  // A few listings are labelled sqft, but their sizes match the sqm in their own descriptions.
  if (/ft|feet/i.test(text(p.list?.area_unit))) notes.push('Labelled sqft in Respacio; sizes taken as sqm, please check')
  const plot = num(v.plot_size)
  const built = num(v.built_size)
  const area = lot ? plot : built
  const lotArea = lot || condo ? null : plot
  if (area === null) notes.push(lot ? 'No lot area' : 'No floor area')

  const rawPin = parsePin(`${text(v.latitude)}, ${text(v.longitude)}`)
  let pin: string | null = null
  if (!rawPin || !pinOk(rawPin)) notes.push('No usable map pin')
  else if (Math.abs(rawPin.lat - DEFAULT_PIN.lat) < 0.0002 && Math.abs(rawPin.lng - DEFAULT_PIN.lng) < 0.0002) notes.push('Map pin is Respacio’s default point; left empty')
  else pin = `${rawPin.lat}, ${rawPin.lng}`

  const fullTitle = oneLine(v.property_title)
  const title = cut(fullTitle, 80)
  let description = text(v.description).replace(/\r\n?/g, '\n')
  if (title !== fullTitle) {
    notes.push('Title shortened to 80 characters; the full title starts the description')
    description = `${fullTitle}\n\n${description}`.trim()
  }
  if (description.length > 2000) {
    notes.push('Description shortened to 2,000 characters')
    description = cut(description, 2000)
  }

  // `default_price` is the price as entered, in pesos. `price` is Respacio's conversion to euros.
  const peso = oneLine(v.currency_code) === 'PHP'
  const price = peso ? num(v.default_price) : null
  if (price === null) notes.push(peso ? 'No price' : `No price in pesos (${oneLine(v.currency_code) || 'no currency'})`)
  const videos = Array.isArray(view.video) ? (view.video as Bag[]) : []
  const video = videos.map((x) => text(x.video_link)).find((x) => /^https?:\/\//i.test(x) && x.length <= 500) ?? null

  const team = [
    ['Title status', customField(view, 'title status')],
    ['Payment terms', customField(view, 'payment terms')],
    ['Respacio agent', oneLine(v.agent)],
  ].filter(([, x]) => x).map(([k, x]) => `${k}: ${x}.`).join(' ')

  return {
    ref,
    typeName,
    place: { city: oneLine(v.municipality_name), barangay: oneLine(v.city_name), complex: oneLine(v.complex_name) },
    values: {
      mode, propertyDetails: blockLot(fullTitle, text(v.description)), pin, area, lotArea, beds: whole(v.bedrooms, 50), baths: whole(v.bathrooms, 50),
      parking: whole(customField(view, 'garage & parking'), 50), storeys: whole(v.storeys, 50), floorLevel: whole(v.floor_number, 100),
      yearBuilt: whole(v.built_year, 2100), title: title || null, description: description || null, videoUrl: video, price: price === null ? null : Math.floor(price),
    },
    teamNotes: team ? cut(team, 300) : null,
    notes,
  }
}

export const toBody = (v: SyncValues): ListingBody => ({ ...v })
