import { route } from '@/lib/route'
import { cursorOk, syncSince } from '@/lib/data-sync'

/** GET /api/sync?since={cursor} (v2 part 03 §3): rows changed since the cursor. */
export const GET = route(async ({ req, ctx }) => {
  const since = new URL(req.url).searchParams.get('since')
  if (!cursorOk(since)) return { error: 'bad_request' }
  return Response.json(await syncSince(ctx, since))
})
