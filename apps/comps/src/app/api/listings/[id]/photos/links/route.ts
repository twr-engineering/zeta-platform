import { idParam } from '@/lib/api'
import { isFail } from '@/lib/data'
import { photoLinks } from '@/lib/data-files'
import { route } from '@/lib/route'

type P = { id: string }

/** GET /api/listings/{id}/photos/links (v2 part 03 §8.3): signed links, valid for up to 12 hours, for every photo. */
export const GET = route<P>(async ({ ctx, params }) => {
  const id = idParam(params.id)
  if (id === null) return { error: 'not_found' }
  const out = await photoLinks(ctx, id)
  return isFail(out) ? out : Response.json(out)
})
