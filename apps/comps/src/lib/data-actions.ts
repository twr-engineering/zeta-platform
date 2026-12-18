/**
 * Listing status actions and the closed deals they make (v2 PRD 02 §5 S5 to S14, S18, S19;
 * 03 §6, §7, §9, §12): reserve, back to active or put back, mark sold or leased, add the sold
 * price, add to the comps, use the deal already saved, take off the market, reopen; the deal
 * edit, delete and restore rules for deals made from listings; the city backfill. Each action
 * locks the listing (`select … for update`), checks the status it starts from and does
 * everything in one transaction. A status action does not compare versions: it changes only
 * status fields, so it cannot overwrite someone's details (03 §9). Not `server-only`.
 */
import type { CompsDeal } from '@zeta/cms-config/types'

import {
  as,
  dealToInput,
  inTx,
  lockVersion,
  loadSettings,
  prepareDeal,
  relId,
  serializeDeal,
  soldListingsToAdd,
  type Ctx,
  type DealJSON,
  type Fail,
  type Req,
} from './data'
import {
  addHistory,
  listingDealData,
  lockListing,
  oneListing,
  statusChanged,
  typeInfoOf,
  type HistoryJSON,
  type ListingJSON,
} from './data-listings'
import { isISODate } from './calendar'
import { DEAL_COPY, DEAL_INPUT_KEYS, buildRecord, inputShapeOk, type DealInput } from './deals'
import { fmtDate, manilaISO, peso, pinText } from './format'
import { parsePin } from './settings'
import { OFF_REASONS, checkClose, checkOff, isoDays, type DialogCheck, type OffReason } from './listings'

type Body = Partial<Record<string, unknown>>
const bad: Fail = { error: 'bad_request' }
const isVersion = (v: unknown) => typeof v === 'number' && Number.isInteger(v) && v > 0
const isDay = (v: unknown) => typeof v === 'string' && isISODate(v)
const textOrNull = (v: unknown, max: number) => v === undefined || v === null || (typeof v === 'string' && v.length <= max)
const PAYMENT = ['Cash', 'Bank loan', 'Pag-IBIG', 'In-house or developer financing', 'Other']
const PROOF = ['Deed of sale', 'Broker confirmation', 'Other']
const oneOfOrNull = (xs: string[]) => (v: unknown) => v === undefined || v === null || (typeof v === 'string' && xs.includes(v))

export const ACTION_BODY = {
  reserve: ['version'],
  activate: ['version'],
  close: ['version', 'price', 'date', 'paymentMode', 'priceProof'],
  soldPrice: ['version', 'price', 'date', 'paymentMode'],
  addToComps: ['version'],
  useExistingDeal: ['version', 'dealId', 'paymentMode', 'priceProof'],
  takeOff: ['version', 'reason', 'date', 'note'],
  reopen: ['version'],
  addSoldListings: ['version'],
} as const

export type ActionOut = { listing: ListingJSON; history: HistoryJSON[] }

/** The deal maps the serializer needs, read inside the transaction. */
async function dealJSON(ctx: Ctx, req: Req, d: CompsDeal): Promise<DealJSON> {
  const { locations, types } = await loadSettings(ctx, [], req)
  return serializeDeal(d, new Map(locations.map((l) => [l.id, l])), new Map(types.map((t) => [t.id, t])))
}

const whole = (v: unknown): number | null => {
  if (v === null || v === undefined || v === '') return null
  const t = String(v).replace(/[₱,\s]/g, '').replace(/\.\d*$/, '')
  return /^\d+$/.test(t) && Number(t) > 0 ? Number(t) : null
}

const onIfNotToday = (date: string, today: string) => (date === today ? '' : ` (on ${fmtDate(date)})`)

/** Is the listing's city used for comps? */
async function compsCity(ctx: Ctx, req: Req, placeId: number): Promise<boolean> {
  const place = await ctx.payload.findByID({ collection: 'comps-locations', id: placeId, depth: 0, ...as(ctx, req) })
  const city = await ctx.payload.findByID({ collection: 'comps-cities', id: relId(place.city)!, depth: 0, ...as(ctx, req) })
  return !!city.usedForComps
}

/** The listing's open market period. */
async function openPeriod(ctx: Ctx, req: Req, id: number) {
  return (await ctx.payload.find({ collection: 'comps-listing-periods', where: { and: [{ listing: { equals: id } }, { endedOn: { exists: false } }] }, depth: 0, limit: 1, ...as(ctx, req) })).docs[0] ?? null
}

/** The listing's last closed period (the one a sale ended). */
async function lastPeriod(ctx: Ctx, req: Req, id: number) {
  return (await ctx.payload.find({ collection: 'comps-listing-periods', where: { listing: { equals: id } }, sort: '-startedOn', depth: 0, limit: 1, ...as(ctx, req) })).docs[0] ?? null
}

/**
 * The end date must not be before the start of the period it ends: a listing put back on the
 * market cannot be sold or taken off before it went back on (PLATFORM.md P34; the PRD only names
 * the date listed, which is the start of the first period).
 */
const beforeRelist = (date: string, startedOn: string, dateListed: string): DialogCheck | null =>
  date < startedOn && startedOn !== dateListed ? { message: `That date is before the listing went back on the market on ${fmtDate(startedOn)}.` } : null

/** A dialog check as the API's error: dates on `date`, prices on `price`; the same-sale check as 409 with the deal. */
async function dialogFail(ctx: Ctx, req: Req, c: DialogCheck, twin: CompsDeal | null): Promise<Fail> {
  if (c.useDeal && twin) return { error: 'sale_already_entered', message: c.message, extra: { deal: await dealJSON(ctx, req, twin) } }
  const field = /date/i.test(c.message) && !/price/i.test(c.message) ? 'date' : /^Enter the (monthly rent|sold price)/.test(c.message) ? 'price' : undefined
  return { error: 'validation', message: c.message, ...(field ? { field } : {}) }
}

/** A hand-entered live deal for the same sale: same place, same property key, same price, not from a listing (04 §8.3 check 11). */
async function sameSaleDeal(ctx: Ctx, req: Req, l: ListingJSON, price: number): Promise<CompsDeal | null> {
  if (!l.propertyKey) return null
  const res = await ctx.payload.find({
    collection: 'comps-deals',
    where: { and: [{ location: { equals: l.placeId } }, { propertyKey: { equals: l.propertyKey } }, { price: { equals: price } }, { listing: { exists: false } }] },
    depth: 0,
    limit: 1,
    ...as(ctx, req),
  })
  return res.docs[0] ?? null
}

/** Inserts the listing's closed deal (S7, S12, S13, S14). The listing must already be saved Closed with its price. */
async function makeDeal(ctx: Ctx, req: Req, id: number): Promise<CompsDeal> {
  const l = (await oneListing(ctx, req, id))!
  const data = await listingDealData(ctx, req, l)
  if (!data) throw new Error(`comps: listing ${id} cannot make a deal`)
  return ctx.payload.create({ collection: 'comps-deals', data: { ...data, version: 1 } as never, depth: 0, ...as(ctx, req) })
}

type Action<T> = (ctx: Ctx, req: Req, l: ListingJSON) => Promise<T | Fail>

/** Shared shape: body check, lock, 404 when gone, status check, then the action. */
async function act<T>(ctx: Ctx, id: number, body: Body, from: (l: ListingJSON) => boolean, refused: (l: ListingJSON) => Fail, fn: Action<T>): Promise<T | Fail> {
  if (!isVersion(body.version)) return bad
  return inTx(ctx.payload, async (req) => {
    const locked = await lockListing(ctx, req, id)
    if (!locked) return { error: 'not_found' }
    if (!from(locked.listing)) return refused(locked.listing)
    return fn(ctx, req, locked.listing)
  })
}

const live = (l: ListingJSON) => l.status === 'Active' || l.status === 'Reserved'

const done = async (ctx: Ctx, req: Req, id: number, history: HistoryJSON[]) => ({ listing: (await oneListing(ctx, req, id))!, history })

// ---------- S5 reserve, S6 back to active, S10 put back ----------

/** POST /api/listings/{id}/reserve (S5). */
export function reserveListing(ctx: Ctx, id: number, body: Body): Promise<ActionOut | Fail> {
  return act(ctx, id, body, (l) => l.status === 'Active', (l) => statusChanged(l.code), async (ctx, req, l) => {
    await ctx.payload.update({ collection: 'comps-listings', id: l.id, data: { status: 'Reserved', reservedOn: manilaISO() }, depth: 0, ...as(ctx, req) })
    return done(ctx, req, l.id, [await addHistory(ctx, req, l.id, 'status', 'Marked reserved')])
  })
}

/** POST /api/listings/{id}/activate: Back to active from Reserved (S6), or Put back on market from Off (S10). */
export function activateListing(ctx: Ctx, id: number, body: Body): Promise<ActionOut | Fail> {
  return act(ctx, id, body, (l) => l.status === 'Reserved' || l.status === 'Off', (l) => statusChanged(l.code), async (ctx, req, l) => {
    if (l.status === 'Reserved') {
      await ctx.payload.update({ collection: 'comps-listings', id: l.id, data: { status: 'Active', reservedOn: null }, depth: 0, ...as(ctx, req) })
      return done(ctx, req, l.id, [await addHistory(ctx, req, l.id, 'status', 'Back to active')])
    }
    const today = manilaISO()
    const off = l.offOn ? Math.max(0, isoDays(l.offOn, today)) : 0
    await ctx.payload.update({ collection: 'comps-listings', id: l.id, data: { status: 'Active', offReason: null, offOn: null, offNote: null, reservedOn: null }, depth: 0, ...as(ctx, req) })
    await ctx.payload.create({ collection: 'comps-listing-periods', data: { listing: l.id, startedOn: today }, depth: 0, ...as(ctx, req) })
    const text = off > 0 ? `Put back on the market after ${off} day${off === 1 ? '' : 's'} off` : 'Put back on the market'
    return done(ctx, req, l.id, [await addHistory(ctx, req, l.id, 'status', text)])
  })
}

// ---------- S7, S8 mark sold or leased ----------

export type CloseOut = ActionOut & { deal: DealJSON | null }

/**
 * POST /api/listings/{id}/close: `{ version, price, date, paymentMode?, priceProof? }`. The
 * dialog checks in order (04 §8.3); a sale with a price in a comps city makes its closed deal
 * in the same transaction; the same sale already entered by hand answers 409
 * `sale_already_entered` with that deal.
 */
export function closeListing(ctx: Ctx, id: number, body: Body): Promise<CloseOut | Fail> {
  if (!isDay(body.date) && body.date !== null && body.date !== '' && body.date !== undefined) return Promise.resolve(bad)
  if (!(body.price === undefined || body.price === null || typeof body.price === 'number' || (typeof body.price === 'string' && body.price.length <= 40))) return Promise.resolve(bad)
  if (!oneOfOrNull(PAYMENT)(body.paymentMode) || !oneOfOrNull(PROOF)(body.priceProof)) return Promise.resolve(bad)
  const marked = (l: ListingJSON): Fail =>
    l.status === 'Closed'
      ? { error: 'status_changed', message: `${l.code} was already marked ${l.mode === 'Rent' ? 'leased' : 'sold'} by someone else. Open it again to check.` }
      : statusChanged(l.code)
  return act(ctx, id, body, live, marked, async (ctx, req, l) => {
    const today = manilaISO()
    const sale = l.mode === 'Sale'
    const date = typeof body.date === 'string' ? body.date : ''
    const price = whole(body.price)
    const makesDeal = sale && price !== null && (await compsCity(ctx, req, l.placeId))
    const twin = makesDeal ? await sameSaleDeal(ctx, req, l, price!) : null
    const type = await typeInfoOf(ctx, req, l.typeId)
    const place = twin ? await ctx.payload.findByID({ collection: 'comps-locations', id: l.placeId, depth: 0, ...as(ctx, req) }) : null
    const c = checkClose({
      action: 'close', mode: l.mode, form: type.form, date, price: body.price === null || body.price === undefined ? '' : String(body.price), today,
      dateListed: l.dateListed!, makesDeal, area: l.area, hasPin: l.lat !== null && l.lng !== null, asking: l.price,
      sameSale: twin ? { place: place!.name, details: twin.details ?? '', price: Number(twin.price), date: twin.dateSold } : null,
    })
    if (c) return dialogFail(ctx, req, c, twin)
    const open = (await openPeriod(ctx, req, l.id))!
    const rel = beforeRelist(date, open.startedOn, l.dateListed!)
    if (rel) return dialogFail(ctx, req, rel, null)
    await ctx.payload.update({
      collection: 'comps-listings',
      id: l.id,
      data: { status: 'Closed', closedPrice: price, closedOn: date, paymentMode: sale ? ((body.paymentMode as never) ?? null) : null, priceProof: sale ? ((body.priceProof as never) ?? null) : null, reservedOn: null },
      depth: 0,
      ...as(ctx, req),
    })
    await ctx.payload.update({ collection: 'comps-listing-periods', id: open.id, data: { endedOn: date, endReason: sale ? 'sold' : 'leased' }, depth: 0, ...as(ctx, req) })
    const deal = makesDeal ? await makeDeal(ctx, req, l.id) : null
    const on = onIfNotToday(date, today)
    const text = !sale ? `Marked leased at ${peso(price!)} a month${on}` : deal ? `Marked sold at ${peso(price!)}, added to the closed deals${on}` : price ? `Marked sold at ${peso(price)}${on}` : `Marked sold, price not known${on}`
    const history = [await addHistory(ctx, req, l.id, 'status', text)]
    return { ...(await done(ctx, req, l.id, history)), deal: deal ? await dealJSON(ctx, req, deal) : null }
  })
}

// ---------- S12 add the sold price ----------

/** POST /api/listings/{id}/sold-price: `{ version, price, date, paymentMode? }` on a sold sale with no price. */
export function addSoldPrice(ctx: Ctx, id: number, body: Body): Promise<CloseOut | Fail> {
  if (!isDay(body.date) && body.date !== null && body.date !== '' && body.date !== undefined) return Promise.resolve(bad)
  if (!(body.price === undefined || body.price === null || typeof body.price === 'number' || (typeof body.price === 'string' && body.price.length <= 40))) return Promise.resolve(bad)
  if (!oneOfOrNull(PAYMENT)(body.paymentMode)) return Promise.resolve(bad)
  const changed = (l: ListingJSON): Fail => ({ error: 'status_changed', message: `${l.code} was changed by someone else. Open it again to check.` })
  return act(ctx, id, body, (l) => l.status === 'Closed' && l.mode === 'Sale' && l.closedPrice === null, changed, async (ctx, req, l) => {
    const today = manilaISO()
    const date = typeof body.date === 'string' ? body.date : ''
    const price = whole(body.price)
    const makesDeal = price !== null && (await compsCity(ctx, req, l.placeId))
    const twin = makesDeal ? await sameSaleDeal(ctx, req, l, price!) : null
    const type = await typeInfoOf(ctx, req, l.typeId)
    const place = twin ? await ctx.payload.findByID({ collection: 'comps-locations', id: l.placeId, depth: 0, ...as(ctx, req) }) : null
    const c = checkClose({
      action: 'addPrice', mode: 'Sale', form: type.form, date, price: body.price === null || body.price === undefined ? '' : String(body.price), today,
      dateListed: l.dateListed!, makesDeal, area: l.area, hasPin: l.lat !== null && l.lng !== null, asking: l.price,
      sameSale: twin ? { place: place!.name, details: twin.details ?? '', price: Number(twin.price), date: twin.dateSold } : null,
    })
    if (c) return dialogFail(ctx, req, c, twin)
    const last = (await lastPeriod(ctx, req, l.id))!
    const rel = beforeRelist(date, last.startedOn, l.dateListed!)
    if (rel) return dialogFail(ctx, req, rel, null)
    await ctx.payload.update({ collection: 'comps-listings', id: l.id, data: { closedPrice: price, closedOn: date, ...(body.paymentMode !== undefined ? { paymentMode: body.paymentMode as never } : {}) }, depth: 0, ...as(ctx, req) })
    if (last.endedOn !== date) await ctx.payload.update({ collection: 'comps-listing-periods', id: last.id, data: { endedOn: date }, depth: 0, ...as(ctx, req) })
    const deal = makesDeal && !l.compsDealRemoved ? await makeDeal(ctx, req, l.id) : null
    const text = deal ? `Sold price added: ${peso(price!)}, added to the closed deals` : `Sold price added: ${peso(price!)}`
    const history = [await addHistory(ctx, req, l.id, 'deal', text)]
    return { ...(await done(ctx, req, l.id, history)), deal: deal ? await dealJSON(ctx, req, deal) : null }
  })
}

// ---------- S13 add to the comps ----------

/** POST /api/listings/{id}/add-to-comps. */
export function addToComps(ctx: Ctx, id: number, body: Body): Promise<(ActionOut & { deal: DealJSON }) | Fail> {
  const changed: Fail = { error: 'status_changed', message: 'That listing has changed. Open it again to check.' }
  if (!isVersion(body.version)) return Promise.resolve(bad)
  return inTx(ctx.payload, async (req) => {
    const locked = await lockListing(ctx, req, id)
    if (!locked) return { error: 'not_found' }
    const l = locked.listing
    if (l.status !== 'Closed' || l.mode !== 'Sale' || l.closedPrice === null || l.liveDealId || l.compsDealRemoved || !(await compsCity(ctx, req, l.placeId))) return changed
    const type = await typeInfoOf(ctx, req, l.typeId)
    if (!(l.area && l.area >= 10)) return { error: 'validation', message: `Add the ${type.form === 'lot' ? 'lot' : 'floor'} area to the listing first, so the closed deal has a price per sqm.` }
    if (l.lat === null || l.lng === null) return { error: 'validation', message: 'Add the map pin to the listing first, so the closed deal can be found as a comp.' }
    const deal = await makeDeal(ctx, req, l.id)
    const history = [await addHistory(ctx, req, l.id, 'deal', 'Added to the closed deals')]
    return { ...(await done(ctx, req, l.id, history)), deal: await dealJSON(ctx, req, deal) }
  })
}

// ---------- use the deal already saved (S7 with a linked deal, decision 8) ----------

/**
 * POST /api/listings/{id}/use-existing-deal: `{ version, dealId, paymentMode?, priceProof? }`.
 * The hand-entered deal becomes the listing's closed deal: the listing takes the deal's sold
 * price and date; the deal takes the listing's place, type, area, pin and days to sell, and
 * keeps everything else of its own (fields that do not fit the listing's type are dropped).
 */
export function useExistingDeal(ctx: Ctx, id: number, body: Body): Promise<(ActionOut & { deal: DealJSON }) | Fail> {
  if (!(typeof body.dealId === 'number' && Number.isInteger(body.dealId) && body.dealId > 0)) return Promise.resolve(bad)
  if (!oneOfOrNull(PAYMENT)(body.paymentMode) || !oneOfOrNull(PROOF)(body.priceProof)) return Promise.resolve(bad)
  const dealChanged: Fail = { error: 'status_changed', message: 'That deal has changed. Open it again to check.' }
  return act(ctx, id, body, (l) => live(l) && l.mode === 'Sale', (l) => statusChanged(l.code), async (ctx, req, l) => {
    const dealId = body.dealId as number
    if ((await lockVersion(ctx.payload, req, 'comps_deals', dealId)) === null) return dealChanged
    const found = await ctx.payload.find({ collection: 'comps-deals', where: { id: { equals: dealId } }, depth: 0, limit: 1, ...as(ctx, req) })
    const deal = found.docs[0]
    if (!deal || relId(deal.listing) !== null || relId(deal.location) !== l.placeId || !l.propertyKey || deal.propertyKey !== l.propertyKey) return dealChanged
    const type = await typeInfoOf(ctx, req, l.typeId)
    const date = deal.dateSold
    if (date < l.dateListed!) return { error: 'validation', message: `That date is before the listing date of ${fmtDate(l.dateListed!)}.` }
    if (!(l.area && l.area >= 10)) return { error: 'validation', message: `Add the ${type.form === 'lot' ? 'lot' : 'floor'} area to the listing first, so the closed deal has a price per sqm.` }
    if (l.lat === null || l.lng === null) return { error: 'validation', message: 'Add the map pin to the listing first, so the closed deal can be found as a comp.' }
    const open = (await openPeriod(ctx, req, l.id))!
    const rel = beforeRelist(date, open.startedOn, l.dateListed!)
    if (rel) return { error: 'validation', message: rel.message }
    const price = Number(deal.price)
    const payment = (body.paymentMode as string | null | undefined) ?? deal.fin ?? null
    await ctx.payload.update({
      collection: 'comps-listings',
      id: l.id,
      data: { status: 'Closed', closedPrice: price, closedOn: date, paymentMode: payment as never, priceProof: (body.priceProof as never) ?? null, reservedOn: null },
      depth: 0,
      ...as(ctx, req),
    })
    await ctx.payload.update({ collection: 'comps-listing-periods', id: open.id, data: { endedOn: date, endReason: 'sold' }, depth: 0, ...as(ctx, req) })
    const after = (await oneListing(ctx, req, l.id))!
    const facts = (await listingDealData(ctx, req, after))!
    // The deal's own record, rebuilt on the listing's type so fields that do not fit are dropped.
    const own = dealToInput(deal)
    const rec = buildRecord({ ...own, pin: `${after.lat}, ${after.lng}`, area: after.area, lotArea: type.form === 'house' ? (after.lotArea ?? own.lotArea) : null }, type)
    const linked = await ctx.payload.update({
      collection: 'comps-deals',
      id: deal.id,
      data: { ...rec, lat: after.lat, lng: after.lng, fin: payment as never, location: after.placeId, propertyType: after.typeId, legacyLocationName: null, legacyTypeName: null, phase: after.phaseId, listing: after.id, dom: facts.dom } as never,
      depth: 0,
      ...as(ctx, req),
    })
    const history = [await addHistory(ctx, req, l.id, 'status', `Marked sold at ${peso(price)}, added to the closed deals${onIfNotToday(date, manilaISO())}`)]
    return { ...(await done(ctx, req, l.id, history)), deal: await dealJSON(ctx, req, linked) }
  })
}

// ---------- S9 take off the market ----------

/** POST /api/listings/{id}/take-off: `{ version, reason, date, note? }`. */
export function takeOffListing(ctx: Ctx, id: number, body: Body): Promise<ActionOut | Fail> {
  if (!(typeof body.reason === 'string' && body.reason in OFF_REASONS)) return Promise.resolve(bad)
  if (!isDay(body.date) && body.date !== null && body.date !== '' && body.date !== undefined) return Promise.resolve(bad)
  if (!textOrNull(body.note, 200)) return Promise.resolve(bad)
  return act(ctx, id, body, live, (l) => statusChanged(l.code), async (ctx, req, l) => {
    const today = manilaISO()
    const date = typeof body.date === 'string' ? body.date : ''
    const c = checkOff({ date, today, dateListed: l.dateListed! })
    if (c) return dialogFail(ctx, req, c, null)
    const open = (await openPeriod(ctx, req, l.id))!
    const rel = beforeRelist(date, open.startedOn, l.dateListed!)
    if (rel) return dialogFail(ctx, req, rel, null)
    const reason = body.reason as OffReason
    const note = typeof body.note === 'string' && body.note.trim() ? body.note.replace(/\s+/g, ' ').trim() : null
    await ctx.payload.update({ collection: 'comps-listings', id: l.id, data: { status: 'Off', offReason: reason, offOn: date, offNote: note, reservedOn: null }, depth: 0, ...as(ctx, req) })
    await ctx.payload.update({ collection: 'comps-listing-periods', id: open.id, data: { endedOn: date, endReason: 'off_market' }, depth: 0, ...as(ctx, req) })
    return done(ctx, req, l.id, [await addHistory(ctx, req, l.id, 'status', `Taken off the market: ${OFF_REASONS[reason].history}${onIfNotToday(date, today)}`)])
  })
}

// ---------- S11 reopen ----------

/**
 * POST /api/listings/{id}/reopen: a new market period from today; the live deal leaves the comps.
 * `compsDealRemoved` is cleared too: it belongs to the sale just undone, and the next sale makes
 * its own deal (PLATFORM.md P34).
 */
export function reopenListing(ctx: Ctx, id: number, body: Body): Promise<(ActionOut & { deletedDealId: number | null }) | Fail> {
  const reopened = (l: ListingJSON): Fail => ({ error: 'status_changed', message: `${l.code} was already reopened by someone else.` })
  return act(ctx, id, body, (l) => l.status === 'Closed', reopened, async (ctx, req, l) => {
    const today = manilaISO()
    await ctx.payload.update({ collection: 'comps-listings', id: l.id, data: { status: 'Active', closedPrice: null, closedOn: null, paymentMode: null, priceProof: null, reservedOn: null, compsDealRemoved: false }, depth: 0, ...as(ctx, req) })
    await ctx.payload.create({ collection: 'comps-listing-periods', data: { listing: l.id, startedOn: today }, depth: 0, ...as(ctx, req) })
    if (l.liveDealId) await ctx.payload.update({ collection: 'comps-deals', id: l.liveDealId, data: { deletedAt: new Date().toISOString(), deletedReason: 'reopened' }, depth: 0, ...as(ctx, req) })
    const history = [await addHistory(ctx, req, l.id, 'status', l.liveDealId ? 'Reopened, closed deal removed from the comps' : 'Reopened')]
    return { ...(await done(ctx, req, l.id, history)), deletedDealId: l.liveDealId }
  })
}

// ---------- S14 city backfill ----------

/** POST /api/cities/{id}/add-sold-listings: `{ version }`. Every ready sold listing of the city gets its deal, in one transaction. */
export async function addSoldListings(ctx: Ctx, cityId: number, body: Body): Promise<{ added: number; missing: number; listings: ListingJSON[]; deals: DealJSON[] } | Fail> {
  if (!isVersion(body.version)) return bad
  return inTx(ctx.payload, async (req) => {
    const saved = await lockVersion(ctx.payload, req, 'comps_cities', cityId)
    if (saved === null) return { error: 'not_found' }
    if (saved !== body.version) return { error: 'version_conflict', message: 'Settings changed while you were editing. Close this window and try again.' }
    const city = await ctx.payload.findByID({ collection: 'comps-cities', id: cityId, depth: 0, ...as(ctx, req) })
    if (!city.usedForComps) return { error: 'conflict', message: 'Settings changed while you were editing. Close this window and try again.' }
    const { ready, missing } = await soldListingsToAdd(ctx, req, cityId)
    const listings: ListingJSON[] = []
    const deals: DealJSON[] = []
    for (const lid of ready) {
      if ((await lockVersion(ctx.payload, req, 'comps_listings', lid)) === null) continue
      const deal = await makeDeal(ctx, req, lid)
      await addHistory(ctx, req, lid, 'deal', `Added to the closed deals when ${city.name} was turned on for comps`)
      deals.push(await dealJSON(ctx, req, deal))
      listings.push((await oneListing(ctx, req, lid))!)
    }
    return { added: deals.length, missing, listings, deals }
  })
}

// ---------- closed deals made from listings (03 §7: S18, S19, restore rules) ----------

const PIN_KEYS = ['locationId', 'legacyLocationName', 'typeId', 'legacyTypeName', 'area', 'pin'] as const

/** Is a sent value the one already saved? Numbers by value; a pin to the five decimals the form shows. */
function sameValue(k: (typeof PIN_KEYS)[number], sent: unknown, saved: unknown): boolean {
  if (k === 'pin') {
    const [a, b] = [parsePin(sent as string | null | undefined), parsePin(saved as string | null | undefined)]
    return !!a && !!b && pinText(a.lat, a.lng) === pinText(b.lat, b.lng)
  }
  if (k === 'area') return Number(sent) === Number(saved)
  return String(sent ?? '') === String(saved ?? '')
}

/** The listing a deal came from, deleted ones too; null when none (or purged). */
async function listingOf(ctx: Ctx, req: Req, d: CompsDeal): Promise<ListingJSON | null> {
  const lid = relId(d.listing)
  if (lid === null) return null
  return (await oneListing(ctx, req, lid, true)) ?? null
}

/**
 * PATCH /api/deals/{id}: `{ version, changes, overwrite? }`. A deal whose listing is a Closed
 * sale keeps the listing's place, type, area and pin (a change to one is refused, issue #77); its
 * date sold may not be before the date listed; a changed price or date moves the listing's sold
 * price, date and last period in the same transaction, recomputes the days to sell and writes
 * H25 (S18).
 */
export async function updateDeal(ctx: Ctx, id: number, body: Body): Promise<{ deal: DealJSON; listing: ListingJSON | null; history: HistoryJSON[] } | Fail> {
  const version = isVersion(body.version) ? (body.version as number) : null
  const changes = body.changes && typeof body.changes === 'object' && !Array.isArray(body.changes) ? (body.changes as Record<string, unknown>) : null
  if (!version || !changes || !Object.keys(changes).every((k) => (DEAL_INPUT_KEYS as readonly string[]).includes(k)) || (body.overwrite !== undefined && typeof body.overwrite !== 'boolean')) return bad
  if (!inputShapeOk(changes)) return bad
  return inTx(ctx.payload, async (req) => {
    const saved = await lockVersion(ctx.payload, req, 'comps_deals', id)
    const current = saved === null ? null : (await ctx.payload.find({ collection: 'comps-deals', where: { id: { equals: id } }, depth: 0, limit: 1, ...as(ctx, req) })).docs[0]
    if (!current) return { error: 'not_found' }
    if (saved !== version && body.overwrite !== true) return { error: 'version_conflict', current: await dealJSON(ctx, req, current) }
    const lid = relId(current.listing)
    if (lid !== null) await lockVersion(ctx.payload, req, 'comps_listings', lid)
    const l = lid === null ? null : await oneListing(ctx, req, lid, true)
    const linked = !!l && l.status === 'Closed' && l.mode === 'Sale'
    const own = dealToInput(current)
    if (linked) {
      const locked = PIN_KEYS.find((k) => k in changes && !sameValue(k, changes[k], own[k]))
      if (locked) return { error: 'validation', message: DEAL_COPY.fromListing(l!.code || null), field: locked }
    }
    const input: DealInput = { ...own, ...(changes as DealInput) }
    if (linked && typeof input.date === 'string' && input.date < l!.dateListed!) return { error: 'validation', message: `That date is before the listing date of ${fmtDate(l!.dateListed!)}.`, field: 'date' }
    const p = await prepareDeal(ctx, req, input, current)
    if ('fail' in p) return p.fail!
    const history: HistoryJSON[] = []
    let data: Record<string, unknown> = { ...p.data }
    let listing: ListingJSON | null = l
    if (linked) {
      const price = p.data.price
      const date = p.data.dateSold
      const priceChanged = price !== l!.closedPrice
      const dateChanged = date !== l!.closedOn
      if (priceChanged || dateChanged) {
        const last = (await lastPeriod(ctx, req, l!.id))!
        if (dateChanged) {
          const rel = beforeRelist(date, last.startedOn, l!.dateListed!)
          if (rel) return { error: 'validation', message: rel.message, field: 'date' }
        }
        await ctx.payload.update({ collection: 'comps-listings', id: l!.id, data: { closedPrice: price, closedOn: date }, depth: 0, ...as(ctx, req) })
        if (dateChanged) await ctx.payload.update({ collection: 'comps-listing-periods', id: last.id, data: { endedOn: date }, depth: 0, ...as(ctx, req) })
        const parts = [
          ...(priceChanged ? [l!.closedPrice ? `sold price changed from ${peso(l!.closedPrice)} to ${peso(price)}` : `sold price set to ${peso(price)}`] : []),
          ...(dateChanged ? [`date sold changed to ${fmtDate(date)}`] : []),
        ]
        history.push(await addHistory(ctx, req, l!.id, 'deal', `Closed deal edited: ${parts.join(', ')}`))
      }
      listing = (await oneListing(ctx, req, l!.id, true))!
      // The listing's facts and days to sell, whatever the form sent (decision 3).
      const facts = (await listingDealData(ctx, req, listing))!
      data = { ...data, location: facts.location, propertyType: facts.propertyType, legacyLocationName: null, legacyTypeName: null, area: facts.area, lat: facts.lat, lng: facts.lng, dom: facts.dom }
    }
    const doc = await ctx.payload.update({ collection: 'comps-deals', id, data: data as never, depth: 0, ...as(ctx, req) })
    return { deal: await dealJSON(ctx, req, doc), listing, history }
  })
}

/** DELETE /api/deals/{id}: soft delete; a deal from a listing marks the listing `compsDealRemoved` (S19). */
export async function trashDeal(ctx: Ctx, id: number): Promise<{ id: number; listing: ListingJSON | null } | Fail> {
  return inTx(ctx.payload, async (req) => {
    if ((await lockVersion(ctx.payload, req, 'comps_deals', id)) === null) return { error: 'not_found' }
    const d = (await ctx.payload.find({ collection: 'comps-deals', where: { id: { equals: id } }, depth: 0, limit: 1, ...as(ctx, req) })).docs[0]
    if (!d) return { error: 'not_found' }
    await ctx.payload.update({ collection: 'comps-deals', id, data: { deletedAt: new Date().toISOString(), deletedReason: 'deleted' }, depth: 0, ...as(ctx, req) })
    const lid = relId(d.listing)
    if (lid === null) return { id, listing: null }
    await lockVersion(ctx.payload, req, 'comps_listings', lid)
    const l = await oneListing(ctx, req, lid, true)
    if (!l) return { id, listing: null }
    if (!l.compsDealRemoved) await ctx.payload.update({ collection: 'comps-listings', id: lid, data: { compsDealRemoved: true }, trash: true, depth: 0, ...as(ctx, req) })
    return { id, listing: (await oneListing(ctx, req, lid, true))! }
  })
}

/**
 * POST /api/deals/{id}/restore: Undo. A deal from a listing comes back only while that listing
 * is still a sold sale with a price and no other live deal; it takes the listing's current facts
 * and clears `compsDealRemoved`. Idempotent.
 */
export async function restoreDeal(ctx: Ctx, id: number): Promise<{ deal: DealJSON; listing: ListingJSON | null } | Fail> {
  return inTx(ctx.payload, async (req) => {
    if ((await lockVersion(ctx.payload, req, 'comps_deals', id)) === null) return { error: 'not_found' }
    const cur = (await ctx.payload.find({ collection: 'comps-deals', where: { id: { equals: id } }, trash: true, depth: 0, limit: 1, ...as(ctx, req) })).docs[0]
    if (!cur) return { error: 'not_found' }
    const lid = relId(cur.listing)
    if (!cur.deletedAt) return { deal: await dealJSON(ctx, req, cur), listing: lid === null ? null : ((await oneListing(ctx, req, lid, true)) ?? null) }
    if (lid !== null) await lockVersion(ctx.payload, req, 'comps_listings', lid)
    const l = await listingOf(ctx, req, cur)
    if (l) {
      if (l.status !== 'Closed' || l.mode !== 'Sale' || l.closedPrice === null)
        return { error: 'status_changed', message: 'This deal cannot be restored, because its listing is no longer sold.' }
      if (l.liveDealId && l.liveDealId !== id) return { error: 'status_changed', message: 'This deal cannot be restored, because its listing has a newer closed deal.' }
    }
    let doc = await ctx.payload.update({ collection: 'comps-deals', id, data: { deletedAt: null, deletedReason: null }, trash: true, depth: 0, ...as(ctx, req) })
    if (!l) return { deal: await dealJSON(ctx, req, doc), listing: null }
    if (l.compsDealRemoved) await ctx.payload.update({ collection: 'comps-listings', id: l.id, data: { compsDealRemoved: false }, trash: true, depth: 0, ...as(ctx, req) })
    const after = (await oneListing(ctx, req, l.id, true))!
    const data = (await listingDealData(ctx, req, after, { note: doc.note ?? null, code: doc.code ?? null, link: doc.link ?? null }))!
    doc = await ctx.payload.update({ collection: 'comps-deals', id, data: data as never, depth: 0, ...as(ctx, req) })
    return { deal: await dealJSON(ctx, req, doc), listing: after }
  })
}
