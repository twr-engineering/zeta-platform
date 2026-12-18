/**
 * Settings rules and copy shared by the browser and the API (v2 PRD part 04 §8.5, §11; part 02
 * §8; part 09 Settings). Pure functions only: the server runs the same checks as the dialogs, so
 * the error a user sees is the same wherever it is caught.
 */

export const KINDS = ['Subdivision', 'Zone'] as const
export type Kind = (typeof KINDS)[number]

export const CATEGORIES = ['Residential', 'Commercial', 'Industrial', 'Agricultural'] as const
export type Category = (typeof CATEGORIES)[number]

export const FORMS = ['lot', 'house', 'condo'] as const
export type Form = (typeof FORMS)[number]

/** "Priced per sqm of" cell text. */
export const FORM_NAME: Record<Form, string> = { lot: 'Lot area', house: 'Floor area', condo: 'Unit floor area' }

/** Type dialog choice-card copy (§7.5.6 FORM_COPY). `null`: the card is hidden for that category. */
export const FORM_COPY: { base: Record<Form, string> } & Record<Category, Record<Form, [string, string] | null>> = {
  base: {
    lot: 'Priced per sqm of lot area. Asks for frontage, corner, view and terrain.',
    house: 'Priced per sqm of floor area. Also asks for lot area, condition, year built, furnishing and parking.',
    condo: 'Priced per sqm of floor area. Asks for bedrooms, floor level, furnishing and parking.',
  },
  Residential: { lot: ['A lot', 'Residential lot, beach lot'], house: ['A house', 'House and lot, townhouse'], condo: ['A condo unit', 'Condo unit'] },
  Commercial: { lot: ['A lot', 'Commercial lot'], house: ['A building', 'Commercial building, shophouse'], condo: ['A unit', 'Condotel unit, office unit'] },
  Industrial: { lot: ['A lot', 'Industrial lot'], house: ['A building', 'Warehouse, factory'], condo: ['A unit', 'Storage or industrial unit'] },
  Agricultural: { lot: ['A lot', 'Farm lot, agricultural land'], house: ['A building', 'Farmhouse, poultry or piggery building'], condo: null },
}

/** "1 deal" / "2 deals". */
export const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

/** Trim and collapse inner spaces (§7.5.5). */
export const cleanName = (s: unknown): string => String(s ?? '').replace(/\s+/g, ' ').trim()

/**
 * v2 part 04 §10.1, in order: Google Maps' degrees format (8°29'21.5"N 124°39'43.2"E, minutes and
 * seconds optional, S and W negative); else the first two numbers separated by a comma or spaces.
 * First is latitude.
 */
export function parsePin(s: unknown): { lat: number; lng: number } | null {
  const t = String(s ?? '')
  const deg = /(\d+(?:\.\d+)?)\s*°\s*(?:(\d+(?:\.\d+)?)\s*['′]\s*)?(?:(\d+(?:\.\d+)?)\s*(?:"|″|'')\s*)?([NSEW])/gi
  const parts = [...t.matchAll(deg)]
  if (parts.length >= 2) {
    const val = (m: RegExpMatchArray) => {
      const v = Number(m[1]) + Number(m[2] ?? 0) / 60 + Number(m[3] ?? 0) / 3600
      return /[SW]/i.test(m[4]) ? -v : v
    }
    const lat = parts.find((m) => /[NS]/i.test(m[4]))
    const lng = parts.find((m) => /[EW]/i.test(m[4]))
    if (lat && lng) return { lat: Math.round(val(lat) * 1e5) / 1e5, lng: Math.round(val(lng) * 1e5) / 1e5 }
  }
  const m = t.match(/(-?\d+(?:\.\d+)?)\s*[, ]\s*(-?\d+(?:\.\d+)?)/)
  return m ? { lat: Number(m[1]), lng: Number(m[2]) } : null
}

/** v2 part 02 §1: inside the Philippines bounds, inclusive. A pin with longitude first falls outside. */
export const PH_BOUNDS = { south: 4.4, north: 21.3, west: 116.0, east: 127.0 } as const
export const pinOk = (p: { lat: number; lng: number } | null): p is { lat: number; lng: number } =>
  !!p && p.lat >= PH_BOUNDS.south && p.lat <= PH_BOUNDS.north && p.lng >= PH_BOUNDS.west && p.lng <= PH_BOUNDS.east

/** Coordinates are stored to 6 decimals (§7.5.5). */
export const round6 = (n: number) => Math.round(n * 1e6) / 1e6

/** The saved name the new one collides with, ignoring case (R17), or ''. */
export function takenName(name: string, existing: { id: number | string; name: string }[], exceptId?: number | string | null): string {
  const n = name.toLowerCase()
  return existing.find((x) => x.id !== exceptId && x.name.toLowerCase() === n)?.name ?? ''
}

export const SETTINGS_COPY = {
  placeName: 'Enter the name of the subdivision or area.',
  typeName: 'Enter the name of the property type.',
  taken: (name: string) => `${name} is already on the list.`,
  // API only: the dialogs' maxlength stops longer names before they are sent.
  tooLong: (n: number) => `Keep the name to ${n} characters.`,
  center: 'Enter a map center inside the Philippines, for example 8.47000, 124.65000.',
  city: 'Choose the city.',
  barangay: 'Choose the barangay the subdivision is in. If it spans two, pick the main one.',
  phaseLong: 'Keep each phase or tower name under 30 characters.',
  conflict: 'Settings changed while you were editing. Close this window and try again.',
  lastComps: 'At least one city has to stay on for comps.',
  cityHasListings: (city: string) => `${city} has listings on the market. Take them off the market before hiding the city.`,
  lastShownPlace: 'At least one subdivision or area has to stay shown.',
  lastShownType: 'At least one property type has to stay shown.',
  lastPlace: 'At least one subdivision or area has to stay.',
  lastType: 'At least one property type has to stay.',
  noneShownLeft: 'At least one has to stay shown in the add form.',
  usedBy: (n: number) => `Used by ${n} closed deal${n === 1 ? '' : 's'} or listing${n === 1 ? '' : 's'}. Hide it instead.`,
  inBin: (n: number) => `Used by ${n} deleted listing${n === 1 ? '' : 's'}, kept for 30 days. Hide it instead.`,
  formLocked: 'How it is priced is locked while deals use it.',
  saveFailed: 'Settings could not be saved. Try again.',
} as const

export type FieldError = { field: string; message: string }

/**
 * The phases box: one per line, trimmed and inner spaces collapsed, blanks dropped; the same name
 * typed twice with different capitals counts once (v2 part 04 §8.5).
 */
export function splitPhases(text: unknown): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const line of String(text ?? '').split(/\r?\n/)) {
    const name = cleanName(line)
    if (!name || seen.has(name.toLowerCase())) continue
    seen.add(name.toLowerCase())
    out.push(name)
  }
  return out
}

export type PlaceInput = { name: string; center: string; kind: Kind; cityId: number | null; barangayId: number | null; phases: string[] }

/** Place dialog checks, in order (v2 part 04 §8.5). Pass the edited id as `exceptId`. */
export function checkPlace(input: PlaceInput, others: { id: number | string; name: string }[], exceptId?: number | string | null): FieldError | null {
  const name = cleanName(input.name)
  if (name.length < 2) return { field: 'name', message: SETTINGS_COPY.placeName }
  if (name.length > 60) return { field: 'name', message: SETTINGS_COPY.tooLong(60) }
  const dup = takenName(name, others, exceptId)
  if (dup) return { field: 'name', message: SETTINGS_COPY.taken(dup) }
  if (!pinOk(parsePin(input.center))) return { field: 'center', message: SETTINGS_COPY.center }
  if (input.cityId === null) return { field: 'city', message: SETTINGS_COPY.city }
  if (input.kind === 'Subdivision' && input.barangayId === null) return { field: 'barangay', message: SETTINGS_COPY.barangay }
  if (input.phases.some((p) => cleanName(p).length > 30)) return { field: 'phases', message: SETTINGS_COPY.phaseLong }
  return null
}

/** Type dialog checks, in order (§7.5.6). */
export function checkType(input: { name: string }, others: { id: number | string; name: string }[], exceptId?: number | string | null): FieldError | null {
  const name = cleanName(input.name)
  if (name.length < 2) return { field: 'name', message: SETTINGS_COPY.typeName }
  if (name.length > 40) return { field: 'name', message: SETTINGS_COPY.tooLong(40) }
  const dup = takenName(name, others, exceptId)
  if (dup) return { field: 'name', message: SETTINGS_COPY.taken(dup) }
  return null
}

/** Toast after a successful add or edit (v2 part 06f §5: the old "{n} deals moved" follow-up is gone). */
export function savedToast(from: string | null, to: string): string {
  if (from === null) return `${to} added`
  if (from === to) return `${to} updated`
  return `${from} renamed to ${to}`
}

/** v2 part 05 §9: the 16 type icons, in grid order, with their names. */
export const TYPE_ICONS = [
  ['lot', 'Lot'],
  ['house', 'House'],
  ['townhouse', 'Townhouse'],
  ['condo', 'Condo tower'],
  ['office', 'Office building'],
  ['store', 'Store'],
  ['warehouse', 'Warehouse'],
  ['factory', 'Factory'],
  ['farm', 'Farm'],
  ['beach', 'Beach'],
  ['view', 'Mountain view'],
  ['tree', 'Trees'],
  ['bed', 'Bed'],
  ['parking', 'Parking'],
  ['key', 'Key'],
  ['fence', 'Fence'],
] as const
export type TypeIcon = (typeof TYPE_ICONS)[number][0]
export const ICON_KEYS: readonly TypeIcon[] = TYPE_ICONS.map(([k]) => k)

/** v2 part 04 §11: the icon a type shows until someone picks one by hand. */
export function defaultIcon(category: Category, form: Form): TypeIcon {
  if (form === 'condo') return 'condo'
  if (form === 'lot') return ({ Residential: 'lot', Commercial: 'store', Industrial: 'factory', Agricultural: 'farm' } as const)[category]
  return ({ Residential: 'house', Commercial: 'office', Industrial: 'warehouse', Agricultural: 'farm' } as const)[category]
}

/** v2 part 02 §8: the four default cities (by PSGC code) and their switches. */
export const DEFAULT_CITIES: { psgc: string; name: string; inForms: boolean; usedForComps: boolean }[] = [
  { psgc: '104305000', name: 'Cagayan de Oro City', inForms: true, usedForComps: true },
  { psgc: '072217000', name: 'Cebu City', inForms: true, usedForComps: false },
  { psgc: '072226000', name: 'Lapu-Lapu City', inForms: true, usedForComps: false },
  { psgc: '103504000', name: 'Iligan City', inForms: false, usedForComps: false },
]

/** v2 part 02 §8: the default places, in this order, inserted in every environment when empty. */
export const DEFAULT_LOCATIONS: { name: string; kind: Kind; city: string; barangay: string | null; lat: number; lng: number; phases: string[] }[] = [
  { name: 'Xavier Estates', kind: 'Subdivision', city: '104305000', barangay: 'Balulang', lat: 8.489, lng: 124.662, phases: ['Phase 1A', 'Phase 1B', 'Phase 2', 'Phase 3', 'Phase 4'] },
  { name: 'Pueblo de Oro', kind: 'Subdivision', city: '104305000', barangay: 'Carmen', lat: 8.462, lng: 124.629, phases: ['Phase 1', 'Phase 2', 'Phase 3'] },
  { name: 'Teakwood Hills', kind: 'Subdivision', city: '104305000', barangay: 'Balulang', lat: 8.477, lng: 124.655, phases: [] },
  { name: 'Gran Europa', kind: 'Subdivision', city: '104305000', barangay: 'Canitoan', lat: 8.471, lng: 124.641, phases: [] },
  { name: 'Centrio', kind: 'Subdivision', city: '104305000', barangay: 'Carmen', lat: 8.478, lng: 124.647, phases: ['Tower 1', 'Tower 2'] },
  { name: 'Uptown main road, north stretch', kind: 'Zone', city: '104305000', barangay: null, lat: 8.484, lng: 124.65, phases: [] },
  { name: 'Uptown main road, south stretch', kind: 'Zone', city: '104305000', barangay: null, lat: 8.47, lng: 124.635, phases: [] },
  { name: 'Uptown inner roads', kind: 'Zone', city: '104305000', barangay: null, lat: 8.476, lng: 124.659, phases: [] },
  { name: 'Mactan Newtown', kind: 'Subdivision', city: '072226000', barangay: 'Mactan', lat: 10.3089, lng: 124.0186, phases: ['Tower 1', 'Tower 2', 'Tower 3'] },
  { name: 'Cebu IT Park', kind: 'Subdivision', city: '072217000', barangay: 'Lahug', lat: 10.3305, lng: 123.906, phases: [] },
]

export const DEFAULT_TYPES: { name: string; form: Form; category: Category }[] = [
  { name: 'Residential lot', form: 'lot', category: 'Residential' },
  { name: 'House and lot', form: 'house', category: 'Residential' },
  { name: 'Commercial lot', form: 'lot', category: 'Commercial' },
  { name: 'Condo unit', form: 'condo', category: 'Residential' },
  { name: 'Beach lot', form: 'lot', category: 'Residential' },
  { name: 'Townhouse', form: 'house', category: 'Residential' },
  { name: 'Commercial building', form: 'house', category: 'Commercial' },
  { name: 'Condotel unit', form: 'condo', category: 'Commercial' },
  { name: 'Warehouse', form: 'house', category: 'Industrial' },
  { name: 'Industrial lot', form: 'lot', category: 'Industrial' },
  { name: 'Agricultural lot', form: 'lot', category: 'Agricultural' },
]

/** §8.5 size band of the price-basis area. */
export const bandOf = (area: number): 'u' | 'm' | 'o' => (area < 300 ? 'u' : area <= 1000 ? 'm' : 'o')
