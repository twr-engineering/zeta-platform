/**
 * The three-way rule for a repeat import. Pure. Per field: only Respacio changed → take it; only
 * the team changed → keep theirs; both changed to different values → a conflict, which keeps the
 * Comps value until someone decides.
 */
import { SYNC_KEYS, type SyncKey, type SyncValues } from './map'

export type Baseline = { source: SyncValues; saved: SyncValues }
export type Use = 'respacio' | 'comps'
export type Conflict = { field: SyncKey; comps: string | number | null; respacio: string | number | null }
/** A decision holds only for the two values the person saw. */
export type Decision = Conflict & { use: Use }
export type Merge = {
  changes: Partial<SyncValues>
  /** Fields where the team's value stays and the CRM's new value is noted as seen. */
  keep: SyncKey[]
  /** Both sides already say the same. */
  agreed: SyncKey[]
  conflicts: Conflict[]
}

export const same = (a: unknown, b: unknown) => String(a ?? '').trim() === String(b ?? '').trim()

export function mergeListing(base: Baseline, respacio: SyncValues, comps: SyncValues, decisions: Decision[] = []): Merge {
  const out: Merge = { changes: {}, keep: [], agreed: [], conflicts: [] }
  for (const field of SYNC_KEYS) {
    const theirs = respacio[field]
    const ours = comps[field]
    if (same(theirs, base.source[field])) continue
    if (same(theirs, ours)) { out.agreed.push(field); continue }
    if (same(ours, base.saved[field])) { (out.changes as Record<string, unknown>)[field] = theirs; continue }
    const d = decisions.find((x) => x.field === field && same(x.comps, ours) && same(x.respacio, theirs))
    if (d?.use === 'respacio') (out.changes as Record<string, unknown>)[field] = theirs
    else if (d?.use === 'comps') out.keep.push(field)
    else out.conflicts.push({ field, comps: ours, respacio: theirs })
  }
  return out
}
