import 'server-only'

import { createHash } from 'node:crypto'

import { apiError } from './api'
import { feedKeyHashes } from './feed'
import { payload } from './payload'

import type { Payload } from 'payload'

/** Calls per minute per feed key (SEC-007). Counted per server instance (PLATFORM.md P39). */
export const FEED_PER_MINUTE = 120
const calls = new Map<string, number[]>()

const sha256 = (s: string) => createHash('sha256').update(s).digest('hex')

/**
 * The public feed's wrapper (v2 03 §10): `Authorization: Bearer {key}` whose SHA-256 is in
 * PUBLIC_FEED_KEYS (else 403), 120 calls a minute per key (else 429), `Cache-Control: public,
 * max-age=60` with an ETag (304 when it matches). Errors carry no listing data.
 */
export function feedRoute<P>(fn: (o: { req: Request; payload: Payload; params: P }) => Promise<Response | { body: unknown } | { error: 'bad_request' | 'not_found' }>) {
  return async (req: Request, { params }: { params: Promise<P> }): Promise<Response> => {
    const auth = req.headers.get('authorization') ?? ''
    const key = /^Bearer (\S{16,200})$/.exec(auth)?.[1]
    const hash = key ? sha256(key) : ''
    if (!key || !feedKeyHashes(process.env.PUBLIC_FEED_KEYS).includes(hash)) return apiError('forbidden')
    const now = Date.now()
    const recent = (calls.get(hash) ?? []).filter((t) => now - t < 60_000)
    if (recent.length >= FEED_PER_MINUTE) return apiError('rate_limited')
    recent.push(now)
    calls.set(hash, recent)
    try {
      const out = await fn({ req, payload: await payload(), params: await params })
      if (out instanceof Response) return out
      if ('error' in out) return apiError(out.error)
      const text = JSON.stringify(out.body)
      const etag = `"${sha256(text).slice(0, 32)}"`
      const headers = { 'Cache-Control': 'public, max-age=60', ETag: etag, 'Content-Type': 'application/json' }
      if (req.headers.get('if-none-match') === etag) return new Response(null, { status: 304, headers })
      return new Response(text, { status: 200, headers })
    } catch (e) {
      console.error(`[comps] feed ${new URL(req.url).pathname} failed:`, e instanceof Error ? e.name : 'error')
      return apiError('server')
    }
  }
}
