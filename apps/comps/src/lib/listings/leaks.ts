/**
 * Finds the words in a title or description that would let a buyer work out where the property is
 * (issue #120 part A2). The result is a warning only and never blocks a save, since "Lot 300 sqm" and
 * "Lot 300" look alike and a guess can be wrong.
 *
 * The text is split into words, numbers and marks, then read from left to right. Pure.
 */
import type { Form } from '../settings'
import type { Status } from './core'

type Tok = { t: string; raw: string; at: number; end: number }
/** A found reference: the tokens from `from` up to, not including, `to`. */
type Ref = { from: number; to: number }

const words = (s: string) => new Set(s.split(' '))

/** A number followed by one of these is a size, a count, a time, a distance or a price. */
const MEASURE = words(
  'sq sqm sqms square m m2 meter meters metre metres ha hectare hectares frontage ' + // size
    'bed beds bedroom bedrooms br brs ba bath baths bathroom bathrooms cr crs toilet toilets tb room rooms kwarto storey storeys story stories ' +
    'floor floors flr level levels car cars garage garages parking unit units door doors balcony balconies title titles side sides corners house houses ' + // count
    'min mins minute minutes minuto hour hours hr hrs year years yr yrs built ride rides ' + // time
    'km kilometer kilometers kilometre kilometres kanto street streets adjacent ' + // distance
    'k thousand million php peso pesos percent per of st nd rd th', // price, share, order
)
/** Between a number and a street name, these make it a phrase and not an address: "5 Minutes Drive". */
const NOT_A_NAME = words('along near from to in at off beside across corner lot lots with walk away wide lane lanes the and for by on block blocks step steps')
const STREET_KIND = words('Street St Drive Dr Road Rd Lane Avenue Ave Boulevard Blvd Extension Ext')
/** "Purok 2 Mango Street": the number belongs to the word before it. */
const NUMBERED_AREA = words('phase purok zone barangay brgy block blk lot')

const isNumber = (k?: Tok) => !!k && /^\d{1,4}$/.test(k.t)
const isLetter = (k?: Tok) => !!k && /^[a-z]$/.test(k.t)
const isDash = (k?: Tok) => k?.t === '-' || k?.t === '–'

function split(text: string): Tok[] {
  return [...text.matchAll(/\d+(?:[.,]\d+)*|\p{L}+(?:['’]\p{L}+)*|\S/gu)].map((m) => ({ t: m[0].toLowerCase(), raw: m[0], at: m.index, end: m.index + m[0].length }))
}

class Reader {
  constructor(private k: Tok[]) {}

  private touches = (i: number) => i > 0 && !!this.k[i] && this.k[i].at === this.k[i - 1].end

  /** Past "no.", "number", "#", "-", ":" and "."; `named` says one of the first three was there. */
  private skipNo(i: number): { i: number; named: boolean } {
    let named = false
    for (; this.k[i]; i++) {
      if (['no', 'num', 'number', '#'].includes(this.k[i].t)) named = true
      else if (!['-', ':', '.'].includes(this.k[i].t)) break
    }
    return { i, named }
  }

  /** The end of a number and its letter ("12", "12A", "12-A"), or null. A letter that is a measure stays out. */
  private number(i: number): number | null {
    if (!isNumber(this.k[i])) return null
    const at = isDash(this.k[i + 1]) ? i + 2 : i + 1
    const letter = isLetter(this.k[at]) && !this.touches(at + 1) && (at === i + 2 || this.touches(at))
    return letter && !MEASURE.has(this.k[at].t) ? at + 1 : i + 1
  }

  /** The number that ends before `i` is an amount. `range` also reads "250-300 sqm" as one. */
  private measured(i: number, range: boolean): boolean {
    const next = this.k[i]
    if (!next) return false
    if (['%', '/', '²'].includes(next.t)) return next.t !== '/' || isNumber(this.k[i + 1])
    if (['x', 'by'].includes(next.t) && /^\d/.test(this.k[i + 1]?.t ?? '')) return true
    if (['block', 'blocks', 'lot', 'lots'].includes(next.t)) return ['away', 'from', 'to', 'for', 'available', 'left'].includes(this.k[i + 1]?.t ?? '')
    if (MEASURE.has(next.t)) return true
    const after = this.k[i + 1]
    if (isDash(next) && after && MEASURE.has(after.t)) return true
    return range && (isDash(next) || next.t === 'to') && /^\d/.test(after?.t ?? '') && this.measured(i + 2, false)
  }

  /** `label` then a number that is not an amount: the end, or null. */
  private labelled(i: number, labels: string[], o: { range?: boolean; plain?: boolean } = {}): number | null {
    if (!labels.includes(this.k[i]?.t ?? '')) return null
    const at = o.plain ? i + 1 : this.skipNo(i + 1).i
    const end = this.number(at)
    if (end === null) return null
    return this.measured(end, o.range ?? false) ? null : end
  }

  private joined(i: number): number {
    if ([',', '&', '/'].includes(this.k[i]?.t ?? '') || isDash(this.k[i])) i++
    return this.k[i]?.t === 'and' ? i + 1 : i
  }

  private block = (i: number) => this.labelled(i, ['block', 'blk'])

  /** "Lot 7", "Lots 7 and 8". A long number is more often a size, so it is checked for a range. */
  private lot(i: number): number | null {
    const long = (this.k[this.skipNo(i + 1).i]?.t.length ?? 0) > 2
    let end = this.labelled(i, ['lot', 'lots', 'lt'], { range: long })
    while (end !== null) {
      const at = this.joined(end)
      const more = at > end ? this.number(at) : null
      if (more === null || isDash(this.k[end]) || this.measured(more, false)) break
      end = more
    }
    return end
  }

  /** Block and lot together, in either order, or one of them alone. */
  private blockAndLot(i: number): number | null {
    const [block, lot] = [this.block(i), this.lot(i)]
    if (block !== null) return this.lot(this.joined(block)) ?? block
    if (lot !== null) return this.block(this.joined(lot)) ?? lot
    // "B5 L6" or "L6 B5": one letter alone says nothing.
    for (const [a, b] of [['b', 'l'], ['l', 'b']]) {
      const first = this.labelled(i, [a], { plain: true })
      const second = first === null ? null : this.labelled(this.joined(first), [b], { plain: true })
      if (second !== null) return second
    }
    return null
  }

  private unit(i: number): number | null {
    const word = this.k[i].t
    const { i: at, named } = this.skipNo(i + 1)
    if (word === 'unit') {
      // "Unit B-12"
      const n = isLetter(this.k[at]) ? (isDash(this.k[at + 1]) ? at + 2 : at + 1) : -1
      if (n > 0 && this.touches(n)) return this.number(n)
      return this.labelled(i, ['unit'], { range: true })
    }
    if (word === 'room' || word === 'rm') return (this.k[at]?.t.length ?? 0) >= 3 ? this.labelled(i, [word]) : null
    return named && (word === 'house' || word === 'door') ? this.number(at) : null
  }

  /** Where a house number starts, with the "#" or "No." before it. */
  private numberSign(i: number): number {
    if (this.k[i - 1]?.t === '#') return i - 1
    const no = this.k[i - 1]?.t === '.' ? i - 2 : i - 1
    return this.k[no]?.t === 'no' ? no : i
  }

  /** "15-A Mango Street": a number, one to three names with a capital, then the kind of street. */
  private street(i: number): Ref | null {
    const before = this.k[i - 1]
    if (before && (NUMBERED_AREA.has(before.t) || (before.t === '.' && NUMBERED_AREA.has(this.k[i - 2]?.t ?? '')) || (isDash(before) && this.touches(i)))) return null
    let at = this.number(i)
    if (at === null) return null
    for (let names = 0; names <= 3; names++) {
      const w = this.k[at]
      if (!w) return null
      if (names > 0 && STREET_KIND.has(w.raw)) return { from: this.numberSign(i), to: at + 1 }
      if (!/^\p{Lu}/u.test(w.raw) || MEASURE.has(w.t) || NOT_A_NAME.has(w.t)) return null
      // "Sta. Cruz" and "Capistrano-Yacapin" are one name each.
      at += this.k[at + 1]?.t === '.' ? 2 : isDash(this.k[at + 1]) && this.touches(at + 1) && this.touches(at + 2) ? 3 : 1
    }
    return null
  }

  all(): Ref[] {
    return this.k.flatMap((_, i) => {
      const to = this.blockAndLot(i) ?? this.unit(i)
      const street = this.street(i)
      return [...(street ? [street] : []), ...(to === null ? [] : [{ from: i, to }])]
    })
  }
}

/** The longest match, else the property details of step 2 word for word (5 letters or more), else ''. */
export function leakIn(text: string | null, details: string | null): string {
  const t = text ?? ''
  const k = split(t)
  const found = new Reader(k).all().map((r) => t.slice(k[r.from].at, k[r.to - 1].end))
  if (found.length) return found.reduce((a, b) => (b.length > a.length ? b : a))
  const d = (details ?? '').trim()
  const at = d.length >= 5 ? t.toLowerCase().indexOf(d.toLowerCase()) : -1
  return at >= 0 ? t.slice(at, at + d.length) : ''
}

/**
 * `leakIn` for one listing: '' where there is nothing to protect. Sold and off-market listings are not
 * public, and an exact pin already tells buyers the place, though for a condo it does not tell the unit.
 */
export function leakOf(x: { text: string | null; details: string | null; webExact: boolean; form: Form; status: Status | null }): string {
  if (x.status === 'Closed' || x.status === 'Off') return ''
  if (x.webExact && x.form !== 'condo') return ''
  return leakIn(x.text, x.details)
}
