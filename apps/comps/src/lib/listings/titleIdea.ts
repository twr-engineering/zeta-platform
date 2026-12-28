/**
 * The suggested title (issue #120 part A2): built from the details already typed, in one fixed
 * pattern, with no AI. '' when there is not enough to go on, or it cannot fit 80 letters. Pure.
 */
import { hasFurnish, hasRooms, type TypeInfo } from '../deals'
import type { Kind } from '../settings'
import type { Mode } from './core'

export type TitleFacts = {
  mode: Mode
  type: (TypeInfo & { name: string }) | null
  place: string | null
  kind: Kind | null
  barangay: string | null
  city: string
  phase: string | null
  beds: number | null
  area: number | null
  corner: boolean
  ridgeView: boolean
  furnishing: string | null
}

const TITLE_MAX = 80

export function titleIdea(x: TitleFacts): string {
  if (!x.type || !x.place) return ''
  const lot = x.type.form === 'lot'
  let place = x.place
  let phase = x.type.form === 'condo' ? '' : (x.phase ?? '')
  // Areas are named for the team ("Uptown main road"); a buyer knows the barangay and city.
  if (x.kind === 'Zone') {
    if (!x.barangay) return ''
    place = `${x.barangay}, ${x.city.replace(/ City$/, '')}`
    phase = ''
  }
  // The form's counter stops at "5+", so a 5 can mean more.
  const beds = !hasRooms(x.type) || x.beds === null ? '' : x.beds === 0 ? 'studio' : x.beds === 5 ? '5+ bedroom' : `${x.beds}-bedroom`
  const extra: string[] = []
  if (lot && x.ridgeView) extra.push('ridge-view')
  if (lot && x.corner) extra.push('corner')
  if (lot && !extra.length && x.area && x.area > 0) extra.push(`${Math.round(x.area).toLocaleString('en-US')} sqm`)
  if (hasFurnish(x.type) && x.furnishing === 'Furnished') extra.push('furnished')

  const name = x.type.name.charAt(0).toLowerCase() + x.type.name.slice(1)
  const put = (words: string[], ph: string) => {
    const t = [...words, beds, name, x.mode === 'Rent' ? 'for rent in' : 'for sale in', place, ph].filter(Boolean).join(' ')
    return t.charAt(0).toUpperCase() + t.slice(1)
  }
  return [put(extra, phase), put(extra, ''), put([], '')].find((t) => t.length <= TITLE_MAX) ?? ''
}
