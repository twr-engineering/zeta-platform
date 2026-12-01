import { idParam } from '@/lib/api'
import { isFail } from '@/lib/data'
import { documentLink } from '@/lib/data-files'
import { route } from '@/lib/route'

type P = { id: string; docId: string }

/** GET /api/listings/{id}/documents/{docId}/link (v2 part 03 §8.2): a 5-minute download link. */
export const GET = route<P>(async ({ ctx, params }) => {
  const id = idParam(params.id)
  const docId = idParam(params.docId)
  if (id === null || docId === null) return { error: 'not_found' }
  const out = await documentLink(ctx, id, docId)
  return isFail(out) ? out : Response.json(out)
})
