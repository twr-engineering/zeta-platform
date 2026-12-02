import { pinText } from '@/lib/format'
import type { LRow } from '@/lib/listings/view'
import type { CmaForm } from '@/lib/store'

/** "Open in the CMA" (06a §7.3 Price check): the listing as the CMA's property card. */
export function cmaFromListing(r: LRow): CmaForm {
  const l = r.l
  const lat = l.lat ?? r.place?.lat ?? 0
  const lng = l.lng ?? r.place?.lng ?? 0
  const s = (n: number | null) => (n === null || n === undefined ? '' : String(n))
  const furn = (l.furnishing ?? '') as CmaForm['furn']
  const cond = (['Brand new', 'Good', 'Needs repair'].includes(l.condition ?? '') ? l.condition : '') as CmaForm['cond']
  return {
    loc: `id:${l.placeId}`,
    type: `id:${l.typeId}`,
    area: s(l.area),
    lotArea: r.info.form === 'house' ? s(l.lotArea) : '',
    frontage: r.info.form === 'lot' ? s(l.frontage) : '',
    corner: l.corner,
    ridge: l.ridgeView,
    terrain: (l.terrain ?? '') as CmaForm['terrain'],
    beds: s(l.beds),
    baths: s(l.baths),
    parking: s(l.parking),
    parkIncl: (l.parkingIncluded ?? '') as CmaForm['parkIncl'],
    cond,
    year: s(l.yearBuilt),
    floor: s(l.floorLevel),
    furn: ['Furnished', 'Semi-furnished', 'Unfurnished', 'Bare'].includes(furn) ? furn : '',
    asking: l.mode === 'Sale' && l.price ? String(l.price) : '',
    pin: pinText(lat, lng),
    lat,
    lng,
    moreOpen: true,
    searchOpen: false,
    locShown: true,
    typeShown: true,
  }
}

