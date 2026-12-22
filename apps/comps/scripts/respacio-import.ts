/**
 * Respacio → Zeta Comps, once or again and again.
 *
 *   pnpm comps respacio:import places --out places.csv
 *       drafts the list of subdivisions and areas. Check it, fix it, then pass it back.
 *   pnpm comps respacio:import run --places places.csv --report report.csv [--decisions report.csv] [--apply]
 *       without --apply nothing is written. Conflicts are listed in the report: write "respacio" or
 *       "comps" in the `use` column and pass the file back with --decisions.
 *
 * Needs DATABASE_URI, PAYLOAD_SECRET and IMPORT_USER_EMAIL (the Comps user the changes are made
 * as). The CSV files hold client data: keep them out of git.
 */
import { readFileSync, writeFileSync } from 'node:fs'

import config from '@payload-config'
import { getPayload } from 'payload'

import type { Ctx } from '../src/lib/data'
import { fromCsv, toCsv } from '../src/lib/respacio/csv'
import type { SyncKey } from '../src/lib/respacio/map'
import type { Decision } from '../src/lib/respacio/merge'
import { ensurePlaces, suggestPlaces } from '../src/lib/respacio/places'
import { readSources, runImport } from '../src/lib/respacio/run'

const [command, ...args] = process.argv.slice(2)
const flag = (name: string) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : undefined }
const stop = (message: string): never => { console.error(`respacio:import: ${message}`); process.exit(1) }

const email = process.env.IMPORT_USER_EMAIL?.trim().toLowerCase()
if (!email) stop('set IMPORT_USER_EMAIL.')
const payload = await getPayload({ config })
const user = (await payload.find({ collection: 'users', where: { email: { equals: email } }, limit: 1, overrideAccess: true })).docs[0]
if (!user) stop(`no user ${email}.`)
const ctx: Ctx = { payload, user }
const sources = await readSources(payload)
console.log(`${sources.active.length} active listings in the website's copy of Respacio.`)

if (command === 'places') {
  const out = flag('out') ?? stop('places needs --out <file>.')
  const csv = await suggestPlaces(ctx, sources.active)
  writeFileSync(out, csv)
  const rows = fromCsv(csv)
  console.log(`${rows.length} rows, ${rows.filter((r) => r.check).length} to check. Saved to ${out}`)
} else if (command === 'run') {
  const file = flag('places') ?? stop('run needs --places <file>.')
  const out = flag('report') ?? stop('run needs --report <file>.')
  const apply = args.includes('--apply')
  const decisions = new Map<string, Decision[]>()
  const decided = flag('decisions')
  for (const r of decided ? fromCsv(readFileSync(decided, 'utf8')) : []) {
    const use = r.use.trim().toLowerCase()
    if (r.result !== 'conflict' || !use) continue
    if (use !== 'respacio' && use !== 'comps') stop(`${r.ref} ${r.field}: use must be "respacio" or "comps".`)
    decisions.set(r.ref, [...(decisions.get(r.ref) ?? []), { field: r.field as SyncKey, comps: r.comps, respacio: r.respacio, use: use as Decision['use'] }])
  }
  const places = await ensurePlaces(ctx, fromCsv(readFileSync(file, 'utf8')), apply)
  const types = new Map((await payload.find({ collection: 'comps-property-types', depth: 0, pagination: false, overrideAccess: true })).docs.map((t) => [t.name, t.id]))
  const res = await runImport(ctx, sources, { places: places.refs, types, apply, decisions, onProgress: (i, n) => { if (i && i % 100 === 0) console.log(`  ${i} of ${n}`) } })
  const rows = [...places.problems.map((p) => ({ ref: '', result: 'place problem', note: `${p.place}: ${p.problem}` })), ...res.report]
  writeFileSync(out, toCsv(['ref', 'result', 'field', 'comps', 'respacio', 'use', 'note'], rows))
  console.log(`${apply ? 'Places added' : 'Places to add'}: ${places.made.length}. Place problems: ${places.problems.length}.`)
  console.log(Object.entries(res.counts).map(([k, n]) => `${k}: ${n}`).join(' · ') || 'Nothing to do.')
  console.log(`${apply ? 'Saved' : 'Dry run, nothing was written'}. Report: ${out}`)
} else stop('use "places" or "run".')
process.exit(0)
