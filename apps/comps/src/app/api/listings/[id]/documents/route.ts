import { idParam, readBody } from '@/lib/api'
import { isFail } from '@/lib/data'
import { ATTACH_KEYS, attachDocuments } from '@/lib/data-files'
import { route } from '@/lib/route'

type P = { id: string }

/** POST /api/listings/{id}/documents (v2 part 03 §8.2): attach confirmed uploads from the panel, H23. */
export const POST = route<P>(async ({ req, ctx, params }) => {
  const id = idParam(params.id)
  if (id === null) return { error: 'not_found' }
  const body = await readBody(req, ATTACH_KEYS)
  if (!body) return { error: 'bad_request' }
  const out = await attachDocuments(ctx, id, body)
  return isFail(out) ? out : Response.json(out)
})
