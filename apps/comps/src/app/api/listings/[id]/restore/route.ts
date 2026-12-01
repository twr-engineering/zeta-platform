import { idParam } from '@/lib/api'
import { route } from '@/lib/route'
import { isFail } from '@/lib/data'
import { restoreListing } from '@/lib/data-listings'

type P = { id: string }

/** POST /api/listings/{id}/restore: Undo a delete (idempotent). */
export const POST = route<P>(async ({ ctx, params }) => {
  const id = idParam(params.id)
  if (id === null) return { error: 'not_found' }
  const out = await restoreListing(ctx, id)
  return isFail(out) ? out : Response.json(out)
})
