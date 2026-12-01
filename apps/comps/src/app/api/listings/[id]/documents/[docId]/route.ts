import { idParam } from '@/lib/api'
import { isFail } from '@/lib/data'
import { removeDocument } from '@/lib/data-files'
import { route } from '@/lib/route'

type P = { id: string; docId: string }

/** DELETE /api/listings/{id}/documents/{docId}?version=n (v2 part 03 §8.2): soft delete, H24. */
export const DELETE = route<P>(async ({ req, ctx, params }) => {
  const id = idParam(params.id)
  const docId = idParam(params.docId)
  if (id === null || docId === null) return { error: 'not_found' }
  const version = idParam(new URL(req.url).searchParams.get('version') ?? '')
  if (version === null) return { error: 'bad_request' }
  const out = await removeDocument(ctx, id, docId, version)
  return isFail(out) ? out : Response.json(out)
})
