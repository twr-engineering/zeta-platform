import { payload } from '@/lib/payload'
import { apiError } from '@/lib/api'
import { errorName } from '@/lib/error-name'
import { cronAuthorized, runPurge } from '@/lib/purge'

/**
 * GET /api/cron/purge: Vercel Cron, nightly at 19:00 UTC (03:00 Asia/Manila), see vercel.json.
 * Permanently deletes closed deals and listings trashed more than 30 days ago, with their files,
 * and uploads never claimed within 24 hours (comps.md C10, v2 01 §12).
 * No session: the cron secret is the only way in.
 */
export const dynamic = 'force-dynamic'

export async function GET(req: Request) {
  if (!cronAuthorized(req.headers.get('authorization'))) return apiError('unauthenticated')
  try {
    const result = await runPurge(await payload())
    console.info(`[comps] nightly purge: ${result.purged} deal(s), ${result.listings} listing(s), ${result.photos} photo(s), ${result.documents} document(s), ${result.uploads} upload(s), ${result.files} file(s) removed`)
    return Response.json(result, { headers: { 'cache-control': 'no-store' } })
  } catch (e) {
    console.error('[comps] nightly purge failed:', errorName(e))
    return apiError('server')
  }
}
