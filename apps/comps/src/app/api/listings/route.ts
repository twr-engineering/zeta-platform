import { readBody } from '@/lib/api'
import { route } from '@/lib/route'
import { isFail } from '@/lib/data'
import { LISTING_POST_KEYS, createListing } from '@/lib/data-listings'

/** POST /api/listings (v2 part 03 §5): `publish` false saves a draft, true publishes. 201 with the listing and its History. */
export const POST = route(async ({ req, ctx }) => {
  const body = await readBody(req, LISTING_POST_KEYS)
  if (!body) return { error: 'bad_request' }
  const out = await createListing(ctx, body)
  return isFail(out) ? out : Response.json(out, { status: 201 })
})
