/**
 * The deal panel (v2 06c §4): title, facts line, asking chip and the Sale, Property and Source
 * sections, each in one fixed order for every type, rows without a value left out.
 */
import type { DealJSON } from './data'
import { FIN_OPTS, FURN_OPTS } from './deals'
import { fmtDate, peso } from './format'
import { listingHref, zetaCode } from './listing'
import type { Form } from './settings'

export type AskingGap = { kind: 'at' } | { kind: 'below' | 'above'; pct: string }

/** gap% = (asking − price) / asking × 100: under 0.05 in size is "At asking". */
export function askingGap(asking: number, price: number): AskingGap {
  const gp = ((asking - price) / asking) * 100
  if (Math.abs(gp) < 0.05) return { kind: 'at' }
  return { kind: gp > 0 ? 'below' : 'above', pct: Math.abs(gp).toFixed(1) }
}

const label = (opts: readonly (readonly [string, string])[], v: string | null) => (v ? (opts.find((o) => o[0] === v)?.[1] ?? v) : null)

/** `parkLabel()`: None / 1 / 2 / 3 or more, then whether it is in the price. */
export function parkLabel(n: number | null, incl: string | null): string | null {
  if (n === null || n === undefined) return null
  let t = n === 0 ? 'None' : n >= 3 ? '3 or more' : String(n)
  if (n > 0 && incl) t += incl === 'Included' ? ', included in the price' : ', sold separately'
  return t
}

/** `bedsLabel()`: the short form used in tables (Studio, 2 BR, 5+ BR). */
export const bedsLabel = (n: number | null) => (n === null || n === undefined ? '' : n === 0 ? 'Studio' : n >= 5 ? '5+ BR' : `${n} BR`)

export type Field =
  | { label: string; kind: 'text'; value: string }
  | { label: 'Link'; kind: 'link'; href: string }
  | { label: 'Listing'; kind: 'listing'; id: number; value: string }

export type PanelSection = { title: 'Sale' | 'Property' | 'Source'; fields: Field[] }

/** The panel title (v2 06c §4): "{place}[, {details}]". */
export const dealTitle = (d: DealJSON) => d.location.name + (d.details ? `, ${d.details}` : '')

/** What the details of a deal or listing are called: by what they are, never "Property details" (issue #120 B2). */
export const detailsName = (kind: 'Subdivision' | 'Zone' | '' | null, form: Form) =>
  kind === 'Zone' ? 'Street address' : form === 'condo' ? 'Unit number' : 'Block and lot'

const n0 = (n: number) => Math.round(n).toLocaleString('en-US')

/**
 * The facts line under the price (v2 06c §4): "3 BR, 2 BA, 1 parking, 120 sqm lot, 90 sqm
 * floor"; lots add "{n} m frontage"; the type when nothing else is recorded.
 */
export function factsLine(d: DealJSON): string {
  const f = d.type.form
  const parts: string[] = []
  if (d.beds !== null) parts.push(d.beds === 0 ? 'Studio' : `${d.beds} BR`)
  if (d.baths !== null) parts.push(`${d.baths} BA`)
  if (d.parking) parts.push(`${d.parking} parking`)
  if (f === 'lot') parts.push(`${n0(d.area)} sqm lot`)
  else {
    if (f === 'house' && d.lotArea) parts.push(`${n0(d.lotArea)} sqm lot`)
    parts.push(`${n0(d.area)} sqm floor`)
  }
  if (f === 'lot' && d.frontage) parts.push(`${d.frontage} m frontage`)
  return parts.length ? parts.join(', ') : d.type.name
}

/** The asking chip (v2 06c §4, CD-030): x = |price − asking| / asking × 100, at under 0.05. */
export function askingChip(asking: number, price: number): { kind: AskingGap['kind']; text: string } {
  const g = askingGap(asking, price)
  if (g.kind === 'at') return { kind: 'at', text: 'Sold at the asking price' }
  return { kind: g.kind, text: `${g.kind === 'above' ? '▲' : '▼'} Sold ${g.pct}% ${g.kind} asking` }
}

/**
 * Where a deal came from: null when entered by hand; `live` is false once its listing is deleted.
 */
export type DealListing = { id: number; code: string | null; live: boolean; photos: number }
export function dealListing(d: Pick<DealJSON, 'listingId' | 'code'>, listings: { id: number; code: string; photoCount: number }[]): DealListing | null {
  if (d.listingId === null) return null
  const l = listings.find((x) => x.id === d.listingId)
  return { id: d.listingId, code: l?.code || d.code || null, live: !!l, photos: l?.photoCount ?? 0 }
}

/** The mini map's caption: why there are no photos (v2 06c §4, T-Q2-27). */
export const noPhotoCaption = (l: DealListing | null) =>
  !l ? 'No photos · not a Zeta listing' : l.live ? 'No photos on the listing' : 'No photos · the listing was deleted'

/**
 * The panel's sections (v2 06c §4), rows with no value left out. `addedBy` is the name of the
 * account that entered the deal. A deal from a listing links to it inside the app and never
 * shows the website address, which stops working once the listing is sold (CD-031).
 */
export function panelSections(d: DealJSON, addedBy: string | null, from: DealListing | null = null): PanelSection[] {
  const t = (lbl: string, v: string | null | undefined): Field[] => (v ? [{ label: lbl, kind: 'text', value: v }] : [])
  const feats = [d.corner ? 'Corner lot' : '', d.view === 'Ridge view' ? 'Ridge view' : '', d.terrain ? (d.terrain === 'Irregular' ? 'Irregular shape' : d.terrain) : '']
    .filter(Boolean)
    .join(', ')
  const f = d.type.form
  const href = from ? '' : listingHref(d)
  const sections: PanelSection[] = [
    {
      title: 'Sale',
      fields: [
        ...t('Date sold', fmtDate(d.date)),
        ...t('Last asking price', d.asking ? peso(d.asking) : null),
        ...t('Days on market', d.dom !== null ? String(d.dom) : null),
        ...t('Mode of payment', label(FIN_OPTS, d.fin)),
      ],
    },
    {
      title: 'Property',
      fields: [
        ...t('Subdivision or area', d.location.name ? (d.location.kind === 'Zone' ? `${d.location.name} (area)` : d.location.name) : null),
        ...t('Phase or tower', d.phase?.name),
        ...t(detailsName(d.location.kind, f), d.details),
        ...t('Lot area', f === 'lot' ? `${n0(d.area)} sqm` : d.lotArea ? `${n0(d.lotArea)} sqm` : null),
        ...t('Floor area', f === 'lot' ? null : `${n0(d.area)} sqm`),
        ...t('Frontage', d.frontage ? `${d.frontage} m` : null),
        ...t('Lot features', feats),
        ...t('Bedrooms', d.beds !== null ? (d.beds === 0 ? 'Studio' : d.beds >= 5 ? '5 or more' : String(d.beds)) : null),
        ...t('Bathrooms', d.baths !== null ? (d.baths >= 5 ? '5 or more' : String(d.baths)) : null),
        ...t('Parking', parkLabel(d.parking, d.parkIncl)),
        ...t('Storeys', d.storeys ? (d.storeys >= 4 ? '4 or more' : String(d.storeys)) : null),
        ...t('Floor level', d.floor ? String(d.floor) : null),
        ...t('Condition', d.cond),
        ...t('Furnishing', label(FURN_OPTS, d.furn)),
        ...t('Year built', d.year ? String(d.year) : null),
      ],
    },
    {
      title: 'Source',
      fields: [
        ...(href ? [{ label: 'Link' as const, kind: 'link' as const, href }] : []),
        ...(from?.live ? [{ label: 'Listing' as const, kind: 'listing' as const, id: from.id, value: from.code ?? 'Open the listing' }] : t('Listing', from?.code)),
        ...t('Listing code', !from && d.code && d.link && zetaCode(d.link) !== d.code.toUpperCase() ? d.code : null),
        ...t('Added by', addedBy),
      ],
    },
  ]
  return sections.filter((x) => x.fields.length)
}
