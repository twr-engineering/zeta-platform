import { idParam, readBody } from '@/lib/api'
import { route } from '@/lib/route'
import { isFail, updateCity } from '@/lib/data'

type P = { id: string }

/** PATCH /api/cities/{id} (v2 part 03 §11): the "In forms" and "Used for comps" switches. */
export const PATCH = route<P>(async ({ req, ctx, params }) => {
  const id = idParam(params.id)
  if (id === null) return { error: 'not_found' }
  const body = await readBody(req, ['version', 'changes'] as const)
  if (!body) return { error: 'bad_request' }
  const out = await updateCity(ctx, id, body)
  return isFail(out) ? out : Response.json(out)
})
