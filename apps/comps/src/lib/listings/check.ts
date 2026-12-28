/**
 * Listing validation, in order (v2 PRD 04 §8.1 to §8.3, BR-024): the same list runs in the
 * browser before sending and on the server, the first failure wins, with the exact copy of part
 * 09. Rows 30, 31 and 34 are dialogs from the API (part 03 §9, §6.1), not checks here.
 */
import { digits } from '../deals'
import { fmtDate, peso } from '../format'
import { parsePin, pinOk } from '../settings'
import { areaWord, type Mode } from './core'
import { phoneProblem, phoneInput, socParse, socProblem, fixUrl, type Country, type Platform } from './contact'
import type { Form } from '../settings'

export type ListingCheck = { field: string | null; message: string }

/** The form's values as typed (strings), plus what the check needs to know about the listing. */
export type ListingInput = {
  /** Draft, or a sold or off-market listing without a live closed deal: "publish only" rows skip. */
  soft: boolean
  /** From Respacio: publishes without block and lot, unit number, frontage and agreement type (issue #120 A3). */
  imported: boolean
  /** Sold, leased or off the market: never asked for the agreement type. */
  past: boolean
  agreementType: string | null
  mode: Mode
  form: Form
  pin: string
  placeId: number | null
  kind: 'Subdivision' | 'Zone' | null
  barangayId: number | null
  details: string
  area: string
  lotArea: string
  frontage: string
  price: string
  dateListedByHand: boolean
  dateListed: string
  title: string
  yearBuilt: string
  floorLevel: string
  agreementSignedOn: string
  agreementEndsOn: string
  commissionType: 'Rate' | 'Fixed' | null
  commissionValue: string
  phoneCountry: Country
  phone: string
  email: string
  socialPlatform: Platform
  social: string
  videoUrl: string
  tourUrl: string
  today: string
  /** Server: the listing as saved, for rows 32 and 33. */
  saved?: { status: string; mode: Mode; firstPeriodEnd: { on: string; reason: 'sold' | 'leased' | 'off_market' } | null }
}

const num = (s: string) => (s.trim() === '' ? NaN : digits(s))
const blank = (s: string) => s.trim() === ''

/** `saveListing`: the first failure of 04 §8.1, or null. */
export function checkListing(x: ListingInput): ListingCheck | null {
  const hard = !x.soft
  const fail = (field: string | null, message: string): ListingCheck => ({ field, message })
  const w = areaWord(x.form)
  const rent = x.mode === 'Rent'

  // 1 to 3: pin
  if (!blank(x.pin)) {
    const p = parsePin(x.pin)
    if (!p) return fail('pin', 'Enter the pin as latitude, longitude, for example 8.48930, 124.66200, or click the map.')
    if (!pinOk(p)) return fail('pin', 'That pin is outside the Philippines. Check that latitude comes first and longitude second.')
  } else if (hard) return fail('pin', 'Add the map pin. Paste it from Google Maps or click the map. A draft can be saved without it.')
  // 4 to 6: place
  if (!x.placeId) return fail('placeId', 'Choose the subdivision or area.')
  if (hard && x.kind === 'Zone' && !x.barangayId) return fail('barangayId', 'Choose the barangay. An area outside subdivisions can run through more than one.')
  if (hard && x.kind === 'Subdivision' && !x.imported && blank(x.details))
    return fail('details', x.form === 'condo' ? 'Enter the property details, such as the tower and unit number.' : 'Enter the property details, such as the block and lot.')
  if ((x.details ?? '').trim().length > 120) return fail('details', 'Keep the property details to 120 characters.')
  // 7 to 12: sizes
  const area = num(x.area)
  if (Number.isNaN(area)) {
    if (hard) return fail('area', `Enter the ${w} area in sqm.`)
  } else if (area < 10 || area > 1_000_000) return fail('area', `Check the ${w} area. It should be between 10 and 1,000,000 sqm.`)
  if (x.form === 'house') {
    const lot = num(x.lotArea)
    if (Number.isNaN(lot)) {
      if (hard) return fail('lotArea', 'Enter the lot area in sqm, from the title.')
    } else if (lot < 10 || lot > 1_000_000) return fail('lotArea', 'Check the lot area. It should be between 10 and 1,000,000 sqm.')
  }
  if (x.form === 'lot') {
    const f = num(x.frontage)
    if (!Number.isNaN(f) && (f < 1 || f > 2000)) return fail('frontage', 'Check the frontage. It should be between 1 and 2,000 metres.')
    if (hard && Number.isNaN(f) && x.kind === 'Zone' && !x.imported) return fail('frontage', 'A lot outside a subdivision needs its frontage in metres.')
  }
  // 13, 14: price
  const price = num(x.price)
  if (Number.isNaN(price) || price <= 0) {
    if (hard) return fail('price', rent ? 'Enter the monthly rent.' : 'Enter the asking price.')
  } else if (!Number.isNaN(area) && area > 0) {
    const pp = price / area
    const [lo, hi] = rent ? [5, 20_000] : [100, 1_000_000]
    if (pp < lo || pp > hi) return fail('price', `That works out to ${peso(pp)} per sqm${rent ? ' a month' : ''}, which looks wrong. Check the area and the ${rent ? 'rent' : 'price'}.`)
  }
  // 15, 16: date listed set by hand
  if (x.dateListedByHand) {
    if (blank(x.dateListed)) return fail('dateListed', 'Enter the date listed.')
    if (x.dateListed > x.today) return fail('dateListed', 'The date listed is in the future.')
  }
  // 17 to 19
  if (hard && x.title.trim().length < 5) return fail('title', 'Enter a short title, such as ridge-view lot in Xavier Estates.')
  if (x.form === 'house' && !blank(x.yearBuilt)) {
    const y = num(x.yearBuilt)
    if (!Number.isInteger(y) || y < 1900 || y > Number(x.today.slice(0, 4)) + 1) return fail('yearBuilt', 'Check the year built.')
  }
  if (x.form === 'condo' && !blank(x.floorLevel)) {
    const f = num(x.floorLevel)
    if (!Number.isInteger(f) || f < 1 || f > 100) return fail('floorLevel', 'Check the floor level.')
  }
  // 20 to 23: agreement and commission
  if (hard && !x.agreementType && !x.imported && !x.past) return fail('agreementType', 'Choose the agreement type, Exclusive or Non-exclusive.')
  if (x.agreementSignedOn && x.agreementEndsOn && x.agreementEndsOn < x.agreementSignedOn) return fail('agreementEndsOn', 'The end date is before the date signed.')
  if (x.commissionType && !blank(x.commissionValue)) {
    const v = Number(x.commissionValue.replace(/[,₱%\s]/g, ''))
    if (!Number.isFinite(v) || v <= 0) return fail('commissionValue', 'Enter the commission as a number.')
    if (x.commissionType === 'Rate' && (v < 0.1 || v > 20)) return fail('commissionValue', 'Check the commission rate. It should be between 0.1% and 20%.')
    if (x.commissionType === 'Fixed' && v < 1000) return fail('commissionValue', 'Check the fixed commission. Enter the full peso amount, such as 300,000.')
  }
  // 24 to 27: seller contact
  const phone = phoneProblem(phoneInput(x.phone, x.phoneCountry))
  if (phone) return fail('phone', phone)
  if (!blank(x.email) && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(x.email.trim())) return fail('email', 'That email does not look right.')
  if (!blank(x.social) && !socParse(x.socialPlatform, x.social)) return fail('social', socProblem(x.socialPlatform))
  // 28, 29: links
  if (!blank(x.videoUrl) && !fixUrl(x.videoUrl)) return fail('videoUrl', 'That video link does not look right. Paste the full link, such as https://youtu.be/...')
  if (!blank(x.tourUrl) && !fixUrl(x.tourUrl)) return fail('tourUrl', 'That 360 tour link does not look right. Paste the full link, such as https://my.matterport.com/show/?m=...')
  // 32, 33: against the saved listing (server)
  if (x.saved) {
    if (x.saved.status === 'Closed' && x.mode !== x.saved.mode)
      return fail(null, `This listing is already ${x.saved.mode === 'Rent' ? 'leased' : 'sold'}. Reopen it before changing it between for sale and for rent.`)
    const end = x.saved.firstPeriodEnd
    if (end && !blank(x.dateListed) && x.dateListed > end.on) {
      const what = end.reason === 'sold' ? 'sold' : end.reason === 'leased' ? 'was leased' : 'left the market'
      return fail('dateListed', `The date listed is after the day it ${what}, ${fmtDate(end.on)}.`)
    }
  }
  return null
}

// ---------- status dialogs (§8.3) ----------

export type CloseInput = {
  /** Mark sold or leased, or Add the sold price on a sold listing. */
  action: 'close' | 'addPrice'
  mode: Mode
  form: Form
  date: string
  price: string
  today: string
  dateListed: string
  /** A deal will be made: a sale, with a sold price, in a city used for comps. */
  makesDeal: boolean
  area: number | null
  hasPin: boolean
  asking: number | null
  /** A hand-entered closed deal for the same sale (same place, key and sold price). */
  sameSale: { place: string; details: string; price: number; date: string } | null
}
export type DialogCheck = { message: string; useDeal?: true }

/** `cdForm` (§8.3), the first failure, or null. */
export function checkClose(x: CloseInput): DialogCheck | null {
  const sale = x.mode === 'Sale'
  if (!x.date) return { message: sale ? 'Enter the date sold.' : 'Enter the date leased.' }
  if (x.date > x.today) return { message: 'That date is in the future.' }
  if (x.date < x.dateListed) return { message: `That date is before the listing date of ${fmtDate(x.dateListed)}.` }
  const price = num(x.price)
  const has = !Number.isNaN(price) && price > 0
  if (!sale && !has) return { message: 'Enter the monthly rent agreed.' }
  if (x.action === 'addPrice' && !has) return { message: 'Enter the sold price.' }
  if (!x.makesDeal || !has) return null
  if (!(x.area && x.area >= 10)) return { message: `Add the ${areaWord(x.form)} area to the listing first, so the closed deal has a price per sqm.` }
  if (!x.hasPin) return { message: 'Add the map pin to the listing first, so the closed deal can be found as a comp.' }
  const pp = price / x.area
  if (pp < 100 || pp > 1_000_000) return { message: `That works out to ${peso(pp)} per sqm, which looks wrong. Check the sold price and the listing’s area.` }
  if (x.asking && x.asking < price / 2) return { message: `The asking price of ${peso(x.asking)} looks far below this sold price. Check the number.` }
  if (x.asking && price < x.asking * 0.4) return { message: `The sold price is far below the asking price of ${peso(x.asking)}. Check the number.` }
  if (x.sameSale)
    return {
      message: `This sale is already in the closed deals: ${x.sameSale.place}, ${x.sameSale.details}, ${peso(x.sameSale.price)}, sold ${fmtDate(x.sameSale.date)}. Delete that deal first, then mark this listing sold, so the sale is not counted twice.`,
      useDeal: true,
    }
  return null
}

/** `odForm` (§8.3): Take off the market. */
export function checkOff(x: { date: string; today: string; dateListed: string }): DialogCheck | null {
  if (!x.date) return { message: 'Enter the date.' }
  if (x.date > x.today) return { message: 'That date is in the future.' }
  if (x.date < x.dateListed) return { message: `That date is before the listing date of ${fmtDate(x.dateListed)}.` }
  return null
}
