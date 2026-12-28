/**
 * What a listing still needs before it can be published (issue #120 parts A3 and A4). The form's
 * step marks and Review step, and a draft's panel, all show this one list. Publish itself still
 * runs `checkListing`. Pure.
 */
import type { Form, Kind } from '../settings'
import type { Mode } from './core'

export type Step = 1 | 2 | 3 | 4 | 5 | 6 | 7
/** `verb`: the link's word. `aria`: the whole thing for screen readers, "Add asking price". */
export type Need = { label: string; field: string; step: Step; verb: 'Add' | 'Choose' | 'Fix'; aria: string }

export type NeedFacts = {
  mode: Mode
  /** Null until a property type is chosen. */
  form: Form | null
  kind: Kind | null
  hasPlace: boolean
  hasPin: boolean
  hasBarangay: boolean
  details: string | null
  area: number | null
  lotArea: number | null
  frontage: number | null
  title: string | null
  price: number | null
  agreementType: string | null
  /** From Respacio: publishes without block and lot, unit number, frontage and agreement type. */
  imported: boolean
}

const lc = (s: string) => s.charAt(0).toLowerCase() + s.slice(1)
const some = (n: number | null) => n !== null && n > 0

export function publishNeeds(x: NeedFacts): Need[] {
  const out: Need[] = []
  const add = (label: string, field: string, step: Step, verb: Need['verb'] = 'Add', aria = `${verb} ${lc(label)}`) => out.push({ label, field, step, verb, aria })
  if (!x.form) add('Property type', 'typeId', 1, 'Choose')
  if (!x.hasPin) add('Map pin', 'pin', 2)
  if (!x.hasPlace) add('Subdivision or area', 'placeId', 2, 'Choose')
  else if (x.kind === 'Zone' && !x.hasBarangay) add('Barangay', 'barangayId', 2, 'Choose')
  else if (x.kind === 'Subdivision' && !x.details?.trim() && !x.imported) add(x.form === 'condo' ? 'Unit number' : 'Block and lot', 'details', 2)
  if (!some(x.area)) add(!x.form ? 'Area' : x.form === 'lot' ? 'Lot area' : 'Floor area', 'area', 3)
  if (x.form === 'house' && !some(x.lotArea)) add('Lot area', 'lotArea', 3)
  if (x.form === 'lot' && x.kind === 'Zone' && !some(x.frontage) && !x.imported) add('Frontage', 'frontage', 3)
  const title = (x.title ?? '').trim()
  if (!title) add('Title', 'title', 4)
  else if (title.length < 5) add('Longer title, at least 5 letters', 'title', 4, 'Fix', 'Fix the title')
  if (!some(x.price)) add(x.mode === 'Rent' ? 'Monthly rent' : 'Asking price', 'price', 5)
  if (!x.agreementType && !x.imported) add('Agreement type', 'agreementType', 6, 'Choose')
  return out
}

/** Under a step's name: "Add {a}", "Choose {a}", "Add {a} and {b}", "Add {a}, {b} and {n} more" (06b §2). */
export function stepNeedText(needs: readonly Need[]): string {
  const w = needs.map((n) => lc(n.label))
  if (!w.length) return ''
  if (w.length === 1) return needs[0].aria
  if (w.length === 2) return `Add ${w[0]} and ${w[1]}`
  return `Add ${w[0]}, ${w[1]} and ${w.length - 2} more`
}

/** The words of "To publish, add {item} and {item}." at the top of a step (06b §10.1). A short title is step 4's only item, and takes no "add". */
export const stepNoteItems = (needs: readonly Need[]): string[] => needs.map((n) => (n.verb === 'Fix' ? 'make the title longer' : lc(n.label)))
