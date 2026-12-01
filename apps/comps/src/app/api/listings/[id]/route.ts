import { idParam, readBody } from '@/lib/api'
import { route } from '@/lib/route'
import { isFail } from '@/lib/data'
import { LISTING_PATCH_KEYS, getListing, patchListing, trashListing } from '@/lib/data-listings'

type P = { id: string }

/** GET /api/listings/{id} (v2 part 03 §5): the listing with History, photos and documents. */
export const GET = route<P>(async ({ ctx, params }) => {
  const id = idParam(params.id)
  if (id === null) return { error: 'not_found' }
  const out = await getListing(ctx, id)
  return isFail(out) ? out : Response.json(out)
})

/** PATCH /api/listings/{id}: `{ version, changes, overwrite?, confirmDuplicate? }`; `status` is never accepted. */
export const PATCH = route<P>(async ({ req, ctx, params }) => {
  const id = idParam(params.id)
  if (id === null) return { error: 'not_found' }
  const body = await readBody(req, LISTING_PATCH_KEYS)
  if (!body) return { error: 'bad_request' }
  const out = await patchListing(ctx, id, body)
  return isFail(out) ? out : Response.json(out)
})

/** DELETE /api/listings/{id}: soft delete, 200 `{ id }`. */
export const DELETE = route<P>(async ({ ctx, params }) => {
  const id = idParam(params.id)
  if (id === null) return { error: 'not_found' }
  const out = await trashListing(ctx, id)
  return isFail(out) ? out : Response.json(out)
})
