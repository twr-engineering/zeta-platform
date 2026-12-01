import { idParam, readBody } from '@/lib/api'
import { route } from '@/lib/route'
import { isFail } from '@/lib/data'
import { ACTION_BODY, activateListing } from '@/lib/data-actions'

type P = { id: string }

/** POST /api/listings/{id}/activate (v2 part 03 §6): Back to active (S6) or Put back on market (S10). */
export const POST = route<P>(async ({ req, ctx, params }) => {
  const id = idParam(params.id)
  if (id === null) return { error: 'not_found' }
  const body = await readBody(req, ACTION_BODY.activate)
  if (!body) return { error: 'bad_request' }
  const out = await activateListing(ctx, id, body)
  return isFail(out) ? out : Response.json(out)
})
