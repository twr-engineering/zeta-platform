/**
 * The Respacio import and its repeat runs. Reads the website's copy of Respacio (collection
 * `listings`, refreshed by its own sync), never Respacio itself. New listings become drafts with
 * their Respacio code. Later runs follow `merge.ts`. Writes go through the app's own create and
 * edit, so its checks, History and search text apply. Safe to repeat and to stop half-way.
 */
import type { Payload } from 'payload'

import { as, isFail, relId, type Ctx, type Fail } from '../data'
import { createListing, listingToInput, oneListing, patchListing, type ListingBody, type ListingJSON } from '../data-listings'
import { SYNC_KEYS, mapListing, placeKey, toBody, type CrmPayload, type Mapped, type SyncValues } from './map'
import { mergeListing, type Baseline, type Decision } from './merge'
import type { PlaceRef, Source } from './places'

export type ReportRow = { ref: string; result: string; field?: string; comps?: string | number | null; respacio?: string | number | null; use?: string; note?: string }
export type RunResult = { counts: Record<string, number>; report: ReportRow[] }

export async function readSources(payload: Payload): Promise<{ active: Source[]; gone: Set<string> }> {
  const active: Source[] = []
  const gone = new Set<string>()
  for (let page = 1; ; page++) {
    const res = await payload.find({ collection: 'listings', limit: 100, page, sort: 'id', depth: 0, overrideAccess: true, select: { crmPayload: true, syncStatus: true, referenceNo: true } })
    for (const d of res.docs) {
      if (d.syncStatus !== 'active') { if (d.referenceNo) gone.add(String(d.referenceNo).toUpperCase()); continue }
      const p = d.crmPayload as CrmPayload
      const v = p?.view?.property_details?.[0]
      if (!v) continue
      const lat = Number(v.complex_lat)
      const lng = Number(v.complex_long)
      active.push({ mapped: mapListing(p), province: String(v.provience_name ?? ''), complexPin: lat > 4 && lng > 100 ? `${lat}, ${lng}` : null })
    }
    if (!res.hasNextPage) break
  }
  return { active, gone }
}

const pick = (b: ListingBody): SyncValues => Object.fromEntries(SYNC_KEYS.map((k) => [k, (b[k] ?? null) as string | number | null])) as SyncValues
export const savedValues = (l: ListingJSON): SyncValues => pick(listingToInput(l))

const why = (f: Fail) => f.message ?? f.error

/** Creates the draft. A value the app refuses is left empty and named, so one bad number never loses a listing. */
async function addListing(ctx: Ctx, m: Mapped, source: SyncValues): Promise<{ notes: string[] } | Fail> {
  const body = toBody(source)
  const notes = [...m.notes]
  let teamNotes = m.teamNotes ?? ''
  for (let tries = 0; tries < 6; tries++) {
    const out = await createListing(ctx, { ...body, teamNotes: teamNotes || null, publish: false }, {
      code: m.ref,
      createdText: 'Imported from Respacio as a draft',
      after: async (req, listing) => {
        await ctx.payload.create({ collection: 'comps-imports', data: { sourceRef: m.ref, listing: listing.id, source, saved: savedValues(listing) }, depth: 0, ...as(ctx, req) })
      },
    })
    if (!isFail(out)) return { notes }
    const field = out.field as keyof ListingBody | undefined
    if (out.error !== 'validation' || !field || field === 'placeId' || body[field] === null || body[field] === undefined) return out
    notes.push(`${field} ${String(body[field])} left empty: ${why(out)}`)
    teamNotes = `${teamNotes} Check ${field}: Respacio says ${String(body[field])}.`.trim().slice(0, 300)
    body[field] = null
  }
  return { error: 'validation', message: 'Too many values were refused' }
}

export async function runImport(
  ctx: Ctx,
  sources: { active: Source[]; gone: Set<string> },
  o: { places: Map<string, PlaceRef>; types: Map<string, number>; apply: boolean; decisions?: Map<string, Decision[]>; onProgress?: (done: number, total: number) => void },
): Promise<RunResult> {
  const counts: Record<string, number> = {}
  const report: ReportRow[] = []
  const add = (row: ReportRow) => { report.push(row) }
  const count = (k: string) => { counts[k] = (counts[k] ?? 0) + 1 }
  const all = { depth: 0, pagination: false, ...as(ctx) } as const
  const links = new Map((await ctx.payload.find({ collection: 'comps-imports', ...all })).docs.map((d) => [d.sourceRef, d]))
  const codes = new Set((await ctx.payload.find({ collection: 'comps-listings', trash: true, select: { code: true }, ...all })).docs.map((d) => d.code))
  const req = {} as Parameters<typeof oneListing>[1]

  for (const [i, { mapped: m }] of sources.active.entries()) {
    o.onProgress?.(i, sources.active.length)
    const place = o.places.get(placeKey(m.place))
    const typeId = m.typeName ? o.types.get(m.typeName) : undefined
    const link = links.get(m.ref)
    if (!place || !typeId) {
      count('skipped')
      add({ ref: m.ref, result: 'skipped', note: !place ? `Place not ready: ${[m.place.complex, m.place.barangay, m.place.city].filter(Boolean).join(', ')}` : 'No matching property type' })
      continue
    }
    const source: SyncValues = { ...m.values, typeId, ...place }

    if (!link) {
      if (codes.has(m.ref)) { count('skipped'); add({ ref: m.ref, result: 'skipped', note: 'Comps already has a listing with this code that did not come from the import' }); continue }
      if (!o.apply) { count('to add'); continue }
      const made = await addListing(ctx, m, source)
      if (isFail(made)) { count('failed'); add({ ref: m.ref, result: 'failed', note: why(made) }); continue }
      count('added')
      add({ ref: m.ref, result: 'added', note: made.notes.join('; ') })
      continue
    }

    const id = relId(link.listing)
    const cur = id ? await oneListing(ctx, req, id) : null
    if (!cur) { count('deleted in Comps'); add({ ref: m.ref, result: 'deleted in Comps', note: 'Not brought back' }); continue }
    const base = { source: link.source, saved: link.saved } as Baseline
    const ours = savedValues(cur)
    const merge = mergeListing(base, source, ours, o.decisions?.get(m.ref))
    for (const c of merge.conflicts) { count('conflicts'); add({ ref: m.ref, result: 'conflict', field: c.field, comps: c.comps, respacio: c.respacio, use: '' }) }
    const fields = Object.keys(merge.changes) as (keyof SyncValues)[]
    if (!fields.length && !merge.keep.length && !merge.agreed.length) { count(merge.conflicts.length ? 'with conflicts' : 'unchanged'); continue }
    if (fields.length && (cur.status === 'Closed' || cur.status === 'Off')) {
      count('not updated')
      add({ ref: m.ref, result: 'not updated', field: fields.join(', '), note: 'The listing is sold, leased or off the market in Comps' })
      continue
    }
    const label = o.apply ? 'updated' : 'to update'
    let after = cur
    if (fields.length && o.apply) {
      const out = await patchListing(ctx, cur.id, { version: cur.version, changes: merge.changes })
      if (isFail(out)) { count('not updated'); add({ ref: m.ref, result: 'not updated', field: fields.join(', '), note: why(out) }); continue }
      after = out.listing
    }
    if (fields.length) {
      count(label)
      for (const f of fields) add({ ref: m.ref, result: label, field: f, comps: ours[f], respacio: source[f] })
    } else count('unchanged')
    if (!o.apply) continue
    const settled = [...fields, ...merge.keep, ...merge.agreed]
    const now = savedValues(after)
    await ctx.payload.update({
      collection: 'comps-imports',
      id: link.id,
      data: {
        source: { ...base.source, ...Object.fromEntries(settled.map((k) => [k, source[k]])) },
        saved: { ...base.saved, ...Object.fromEntries(settled.map((k) => [k, now[k]])) },
      },
      depth: 0,
      ...as(ctx),
    })
  }
  const here = new Set(sources.active.map((s) => s.mapped.ref))
  for (const ref of links.keys())
    if (!here.has(ref) && sources.gone.has(ref)) { count('gone from Respacio'); add({ ref, result: 'gone from Respacio', note: 'Left as it is in Comps' }) }
  return { counts, report }
}
