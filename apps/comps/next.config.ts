import { withPayload } from '@payloadcms/next/withPayload'
import type { NextConfig } from 'next'
import path from 'path'
import { fileURLToPath } from 'url'

import { SECURITY_HEADERS } from './src/lib/csp'

const dirname = path.dirname(fileURLToPath(import.meta.url))

const nextConfig: NextConfig = {
  // Workspace packages ship TypeScript source.
  transpilePackages: ['@zeta/cms-config', '@zeta/parity'],
  // Monorepo root: pnpm's store and packages/* live there.
  turbopack: { root: path.resolve(dirname, '../..') },
  // NFR-004, NFR-010: fixed security headers on every response (the CSP itself is set per request
  // in proxy.ts, because it carries a nonce).
  async headers() {
    return [
      { source: '/:path*', headers: SECURITY_HEADERS },
      // v2 API-018: every API answer (auth included) is private and never cached, except the public
      // feed, which sets its own `public, max-age=60` and ETag (v2 03 §10).
      { source: '/api/:path((?!public/).*)', headers: [{ key: 'Cache-Control', value: 'no-store' }] },
    ]
  },
  poweredByHeader: false,
  // v2 L5: image work and the S3 client run as plain Node packages (the HEIC decoder carries its
  // WASM inline, which bundling would only slow down).
  serverExternalPackages: ['heic-decode', 'libheif-js', '@aws-sdk/client-s3', '@aws-sdk/s3-request-presigner'],
}

// withPayload keeps Payload's server-only dependencies (db driver, sharp) out of the bundle.
// Comps serves no Payload admin; it only uses the Local API from its route handlers.
export default withPayload(nextConfig, { devBundleServerPackages: false })
