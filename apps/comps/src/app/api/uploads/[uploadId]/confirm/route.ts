import { isFail } from '@/lib/data'
import { confirmUpload } from '@/lib/data-files'
import { route } from '@/lib/route'

type P = { uploadId: string }

/** POST /api/uploads/{uploadId}/confirm (v2 part 03 §8.1 step 3): check the stored file; photos get their sizes. */
export const POST = route<P>(async ({ ctx, params }) => {
  const out = await confirmUpload(ctx, params.uploadId)
  return isFail(out) ? out : Response.json(out)
})
