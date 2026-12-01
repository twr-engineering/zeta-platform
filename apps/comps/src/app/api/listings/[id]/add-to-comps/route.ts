import { idParam, readBody } from '@/lib/api'
import { route } from '@/lib/route'
import { isFail } from '@/lib/data'
import { ACTION_BODY, addToComps } from '@/lib/data-actions'

type P = { id: string }

/** POST /api/listings/{id}/add-to-comps (v2 part 03 §6): Add to the comps (S13). */
export const POST = route<P>(async ({ req, ctx, params }) => {
  const id = idParam(params.id)
  if (id === null) return { error: 'not_found' }
  const body = await readBody(req, ACTION_BODY.addToComps)
  if (!body) return { error: 'bad_request' }
  const out = await addToComps(ctx, id, body)
  return isFail(out) ? out : Response.json(out)
})
