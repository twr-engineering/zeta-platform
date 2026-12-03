import { feedList } from '@/lib/data-feed'
import { feedQuery } from '@/lib/feed'
import { feedRoute } from '@/lib/feed-route'

/** GET /api/public/listings (v2 03 §10): the read-only feed for the website, with its feed key. */
export const GET = feedRoute(async ({ req, payload }) => {
  const q = feedQuery(new URL(req.url).searchParams)
  if (!q) return { error: 'bad_request' }
  return { body: await feedList(payload, q) }
})
