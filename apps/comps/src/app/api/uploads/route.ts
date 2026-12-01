import { readBody } from '@/lib/api'
import { isFail } from '@/lib/data'
import { UPLOAD_KEYS, startUpload } from '@/lib/data-files'
import { route } from '@/lib/route'

/** POST /api/uploads (v2 part 03 §8.1 step 1): size check, then a 10-minute signed upload link. */
export const POST = route(async ({ req, ctx }) => {
  const body = await readBody(req, UPLOAD_KEYS)
  if (!body) return { error: 'bad_request' }
  const out = await startUpload(ctx, body)
  return isFail(out) ? out : Response.json(out)
})
