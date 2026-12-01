import { idParam, readBody } from '@/lib/api'
import { route } from '@/lib/route'
import { isFail } from '@/lib/data'
import { ACTION_KEYS, publishListing } from '@/lib/data-listings'

type P = { id: string }

/** POST /api/listings/{id}/publish (v2 part 03 §6): publish a draft. */
export const POST = route<P>(async ({ req, ctx, params }) => {
  const id = idParam(params.id)
  if (id === null) return { error: 'not_found' }
  const body = await readBody(req, ACTION_KEYS)
  if (!body) return { error: 'bad_request' }
  const out = await publishListing(ctx, id, body)
  return isFail(out) ? out : Response.json(out)
})
