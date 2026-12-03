import { feedOne } from '@/lib/data-feed'
import { feedRoute } from '@/lib/feed-route'

/** GET /api/public/listings/{code} (v2 03 §10): one Active or Reserved listing, else 404. */
export const GET = feedRoute<{ code: string }>(async ({ payload, params }) => {
  if (!/^[A-Za-z0-9-]{2,30}$/.test(params.code)) return { error: 'not_found' }
  const item = await feedOne(payload, params.code)
  return item ? { body: item } : { error: 'not_found' }
})
