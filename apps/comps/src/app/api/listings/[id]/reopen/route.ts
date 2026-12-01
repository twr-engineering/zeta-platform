import { idParam, readBody } from '@/lib/api'
import { route } from '@/lib/route'
import { isFail } from '@/lib/data'
import { ACTION_BODY, reopenListing } from '@/lib/data-actions'

type P = { id: string }

/** POST /api/listings/{id}/reopen (v2 part 03 §6): Reopen (S11). */
export const POST = route<P>(async ({ req, ctx, params }) => {
  const id = idParam(params.id)
  if (id === null) return { error: 'not_found' }
  const body = await readBody(req, ACTION_BODY.reopen)
  if (!body) return { error: 'bad_request' }
  const out = await reopenListing(ctx, id, body)
  return isFail(out) ? out : Response.json(out)
})
