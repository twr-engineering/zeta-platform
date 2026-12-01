import { idParam, readBody } from '@/lib/api'
import { route } from '@/lib/route'
import { isFail } from '@/lib/data'
import { ACTION_BODY, closeListing } from '@/lib/data-actions'

type P = { id: string }

/** POST /api/listings/{id}/close (v2 part 03 §6): Mark sold or leased (S7, S8). */
export const POST = route<P>(async ({ req, ctx, params }) => {
  const id = idParam(params.id)
  if (id === null) return { error: 'not_found' }
  const body = await readBody(req, ACTION_BODY.close)
  if (!body) return { error: 'bad_request' }
  const out = await closeListing(ctx, id, body)
  return isFail(out) ? out : Response.json(out)
})
