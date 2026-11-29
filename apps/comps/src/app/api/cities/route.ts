import { route } from '@/lib/route'
import { listAllCities } from '@/lib/data'

/** GET /api/cities?all=1 (v2 part 03 §11): every PSGC city and municipality, for "Add a city". */
export const GET = route(async ({ req, ctx }) => {
  if (new URL(req.url).searchParams.get('all') !== '1') return { error: 'bad_request' }
  return Response.json(await listAllCities(ctx))
})
