/**
 * npm run storage:check — checks a real S3 store (Supabase Storage on Lead Magnet) does what the
 * app relies on (PLATFORM.md P35): a signed upload link takes a body of the signed size and
 * refuses any other size; a signed download link answers `Content-Disposition: attachment` and
 * the overridden type; the object can be read back and deleted. Writes one small object under
 * `checks/` in each bucket and removes it. Needs the STORAGE_S3_* variables.
 */
import { randomUUID } from 'node:crypto'

import { deleteKeys, headSize, presignGet, presignPut, storageConfigured, type BucketKind } from '../src/lib/storage'

if (!storageConfigured()) {
  console.error('storage:check needs STORAGE_S3_ENDPOINT, STORAGE_S3_ACCESS_KEY_ID and STORAGE_S3_SECRET_ACCESS_KEY.')
  process.exit(1)
}

const results: [string, boolean, string][] = []
const check = (name: string, ok: boolean, detail = '') => results.push([name, ok, detail])

for (const kind of ['documents', 'photos'] as BucketKind[]) {
  const key = `checks/${randomUUID()}.txt`
  const body = new TextEncoder().encode('zeta storage check')
  try {
    // A body of another size is refused (the size is signed).
    const wrong = await fetch(await presignPut(kind, key, { bytes: body.length + 5, expiresIn: 120 }), { method: 'PUT', body })
    check(`${kind}: upload of the wrong size refused`, wrong.status >= 400, `HTTP ${wrong.status}`)
    const put = await fetch(await presignPut(kind, key, { bytes: body.length, expiresIn: 120 }), { method: 'PUT', body })
    check(`${kind}: upload through the signed link`, put.ok, `HTTP ${put.status}`)
    check(`${kind}: stored size read back`, (await headSize(kind, key)) === body.length)
    const get = await fetch(await presignGet(kind, key, { expiresIn: 120, download: 'Check file ü.txt', contentType: 'application/octet-stream' }))
    const cd = get.headers.get('content-disposition') ?? ''
    check(`${kind}: download answers as an attachment with the name`, get.ok && cd.startsWith('attachment') && cd.includes('filename'), cd || `HTTP ${get.status}`)
    check(`${kind}: download answers the overridden type`, get.headers.get('content-type') === 'application/octet-stream', get.headers.get('content-type') ?? '')
    check(`${kind}: download body intact`, (await get.text()) === 'zeta storage check')
  } catch (e) {
    check(`${kind}: no errors`, false, e instanceof Error ? e.message : String(e))
  } finally {
    await deleteKeys(kind, [key]).catch(() => undefined)
    check(`${kind}: test object removed`, (await headSize(kind, key).catch(() => -1)) === null)
  }
}

for (const [name, ok, detail] of results) console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? `  (${detail})` : ''}`)
process.exit(results.every(([, ok]) => ok) ? 0 : 1)
