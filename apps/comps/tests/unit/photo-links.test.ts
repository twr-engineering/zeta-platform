import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { LINK_SECONDS, PHOTO_PERIOD_SECONDS, photoPeriod } from '@/lib/files'
import { filesChanged, withPhotoLinks, type FilesState } from '@/lib/listings/formFiles'
import { presignGet, presignPhoto } from '@/lib/storage'

// NFR-003 and the storage transfer: a photo the browser has is not downloaded again. Both halves
// matter: the address must stay the same, and the answer must say it may be kept.
describe('photo links', () => {
  beforeEach(() => {
    vi.stubEnv('STORAGE_S3_ENDPOINT', 'https://files.example.test')
    vi.stubEnv('STORAGE_S3_ACCESS_KEY_ID', 'test-key')
    vi.stubEnv('STORAGE_S3_SECRET_ACCESS_KEY', 'test-secret')
    vi.useFakeTimers({ toFake: ['Date'] })
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllEnvs()
  })
  const at = async (iso: string, sign: () => Promise<string>) => {
    vi.setSystemTime(new Date(iso))
    return sign()
  }
  const photo = () => presignPhoto('photos/a/w400.webp')

  it('the same address all period long, a new one in the next period', async () => {
    const first = await at('2026-12-24T06:00:00Z', photo)
    expect(await at('2026-12-24T08:13:45Z', photo)).toBe(first)
    expect(await at('2026-12-24T11:59:59Z', photo)).toBe(first)
    expect(await at('2026-12-24T12:00:00Z', photo)).not.toBe(first)
  })

  it('asks for private caching, no longer than any link still works, and stops within 12 hours', async () => {
    const q = new URL(await at('2026-12-24T11:59:59Z', photo)).searchParams
    expect(q.get('response-cache-control')).toBe('private, max-age=21600, immutable')
    expect(q.get('X-Amz-Date')).toBe('20261224T060000Z')
    expect(q.get('X-Amz-Expires')).toBe('43200')
    expect(PHOTO_PERIOD_SECONDS * 2).toBeLessThanOrEqual(LINK_SECONDS.photo)
  })

  it('document links keep the real time and are never told to be kept', async () => {
    const doc = () => presignGet('documents', 'uploads/a', { expiresIn: LINK_SECONDS.document })
    const q = new URL(await at('2026-12-24T08:13:45Z', doc)).searchParams
    expect(q.get('X-Amz-Date')).toBe('20261224T081345Z')
    expect(q.has('response-cache-control')).toBe(false)
  })

  it('photoPeriod is the start of the 6 hours', () => {
    expect(new Date(photoPeriod(Date.parse('2026-12-24T11:59:59.999Z'))).toISOString()).toBe('2026-12-24T06:00:00.000Z')
  })
})

describe('new links in an open form', () => {
  it('change only the links: order, new uploads and removals stay, and nothing counts as an edit', () => {
    const s: FilesState = {
      photos: [
        { key: 'pn1', id: null, uploadId: 'u1', url: 'old-u1', name: 'new.jpg', state: 'ok' },
        { key: 'p7', id: 7, uploadId: null, url: 'old-7', name: 'Photo 1', state: 'ok' },
        { key: 'pn2', id: null, uploadId: null, url: null, name: 'bad.jpg', state: 'fail', message: 'x' },
      ],
      docs: [],
      removedPhotos: [8],
      removedDocs: [],
    }
    const out = withPhotoLinks(s, new Map([['p7', 'new-7'], ['pn1', 'new-u1'], ['p8', 'gone']]))
    expect(out.photos.map((p) => [p.key, p.url])).toEqual([['pn1', 'new-u1'], ['p7', 'new-7'], ['pn2', null]])
    expect(out.removedPhotos).toEqual([8])
    expect(filesChanged({ ...out, removedPhotos: [] }, { ...s, removedPhotos: [] })).toBe(false)
  })
})
