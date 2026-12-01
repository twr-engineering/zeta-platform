import { idParam, readBody } from '@/lib/api'
import { route } from '@/lib/route'
import { isFail } from '@/lib/data'
import { ACTION_BODY, addSoldListings } from '@/lib/data-actions'

type P = { id: string }

/** POST /api/cities/{id}/add-sold-listings (v2 part 03 §11): S14 for every ready sold listing of the city. */
export const POST = route<P>(async ({ req, ctx, params }) => {
  const id = idParam(params.id)
  if (id === null) return { error: 'not_found' }
  const body = await readBody(req, ACTION_BODY.addSoldListings)
  if (!body) return { error: 'bad_request' }
  const out = await addSoldListings(ctx, id, body)
  return isFail(out) ? out : Response.json(out)
})
