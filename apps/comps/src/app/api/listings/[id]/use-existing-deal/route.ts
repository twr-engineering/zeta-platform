import { idParam, readBody } from '@/lib/api'
import { route } from '@/lib/route'
import { isFail } from '@/lib/data'
import { ACTION_BODY, useExistingDeal } from '@/lib/data-actions'

type P = { id: string }

/** POST /api/listings/{id}/use-existing-deal (v2 part 03 §6): Use the deal already saved (decision 8). */
export const POST = route<P>(async ({ req, ctx, params }) => {
  const id = idParam(params.id)
  if (id === null) return { error: 'not_found' }
  const body = await readBody(req, ACTION_BODY.useExistingDeal)
  if (!body) return { error: 'bad_request' }
  const out = await useExistingDeal(ctx, id, body)
  return isFail(out) ? out : Response.json(out)
})
