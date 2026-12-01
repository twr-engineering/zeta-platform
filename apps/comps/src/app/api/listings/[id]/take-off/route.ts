import { idParam, readBody } from '@/lib/api'
import { route } from '@/lib/route'
import { isFail } from '@/lib/data'
import { ACTION_BODY, takeOffListing } from '@/lib/data-actions'

type P = { id: string }

/** POST /api/listings/{id}/take-off (v2 part 03 §6): Take off the market (S9). */
export const POST = route<P>(async ({ req, ctx, params }) => {
  const id = idParam(params.id)
  if (id === null) return { error: 'not_found' }
  const body = await readBody(req, ACTION_BODY.takeOff)
  if (!body) return { error: 'bad_request' }
  const out = await takeOffListing(ctx, id, body)
  return isFail(out) ? out : Response.json(out)
})
