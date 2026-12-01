import { route } from '@/lib/route'
import { loadFullBootstrap } from '@/lib/data-listings'

/** GET /api/bootstrap (v2 part 03 §3): user, Settings, deals, listings and the Manila day. */
export const GET = route(async ({ ctx }) => Response.json(await loadFullBootstrap(ctx)))
