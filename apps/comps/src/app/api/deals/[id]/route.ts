import { idParam, readBody } from '@/lib/api'
import { route } from '@/lib/route'
import { DEAL_PATCH_KEYS, isFail } from '@/lib/data'
import { trashDeal, updateDeal } from '@/lib/data-actions'

type P = { id: string }

/** PATCH /api/deals/{id} (v2 part 03 §7): `{ version, changes, overwrite? }`. 404 unknown or deleted; 409 version_conflict. */
export const PATCH = route<P>(async ({ req, ctx, params }) => {
  const id = idParam(params.id)
  if (id === null) return { error: 'not_found' }
  const body = await readBody(req, DEAL_PATCH_KEYS)
  if (!body) return { error: 'bad_request' }
  const out = await updateDeal(ctx, id, body)
  return isFail(out) ? out : Response.json(out)
})

/** DELETE /api/deals/{id} (§14.3): soft delete, 200 { id, listing }. */
export const DELETE = route<P>(async ({ ctx, params }) => {
  const id = idParam(params.id)
  if (id === null) return { error: 'not_found' }
  const out = await trashDeal(ctx, id)
  return isFail(out) ? out : Response.json(out)
})
