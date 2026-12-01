import { describe, expect, it } from 'vitest'

import { buildCsp, fileOrigin } from '@/lib/csp'
import { FILE_COPY, cleanFileName, downloadType, photoType, sniff, unsafeDocument, uploadRequestOk } from '@/lib/files'

const bytes = (...xs: (number | string)[]) => new Uint8Array(xs.flatMap((x) => (typeof x === 'string' ? [...x].map((c) => c.charCodeAt(0)) : [x])))
const ftyp = (major: string, ...compat: string[]) => {
  const body = ['ftyp', major, '\0\0\0\0', ...compat].join('')
  return bytes(0, 0, 0, 8 + body.length - 4, body)
}

// SEC-006, 01 §8, 03 §8: the real type from the first bytes, and which documents are unsafe.
describe('sniff', () => {
  it.each([
    ['image/jpeg', bytes(0xff, 0xd8, 0xff, 0xe0)],
    ['image/png', bytes(0x89, 'PNG', 0x0d, 0x0a, 0x1a, 0x0a)],
    ['image/webp', bytes('RIFF', 0, 0, 0, 0, 'WEBPVP8 ')],
    ['image/heic', ftyp('heic', 'mif1', 'heic')],
    ['image/heic', ftyp('mif1', 'mif1', 'heix')],
    ['image/avif', ftyp('avif', 'mif1', 'avif')],
    ['video/mp4', ftyp('isom', 'isom', 'mp41')],
    ['application/pdf', bytes('%PDF-1.7')],
    ['application/zip', bytes('PK', 3, 4, 20)],
    ['application/x-ole-storage', bytes(0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1)],
    ['application/x-msdownload', bytes('MZ', 0x90, 0)],
    ['application/x-elf', bytes(0x7f, 'ELF')],
    ['text/x-script', bytes('#!/bin/sh\necho hi')],
    ['text/html', bytes(0xef, 0xbb, 0xbf, '  <!DOCTYPE html><html>')],
    ['text/html', bytes('<script>alert(1)</script>')],
    ['image/svg+xml', bytes('<?xml version="1.0"?>\n<svg xmlns="http://www.w3.org/2000/svg">')],
    ['image/svg+xml', bytes('<svg onload="x()">')],
    ['application/xml', bytes('<?xml version="1.0"?><root/>')],
    ['text/plain', bytes('Blk 7 Lot 12, Xavier Estates\n')],
    ['application/octet-stream', bytes(0, 1, 2, 3, 0xfe)],
  ])('%s', (want, b) => expect(sniff(b)).toBe(want))
})

describe('documents served safely', () => {
  it('executables, scripts and markup are unsafe by their bytes or their name; they download as octet-stream', () => {
    expect(unsafeDocument('application/x-msdownload', 'setup.pdf')).toBe(true)
    expect(unsafeDocument('text/plain', 'run.bat')).toBe(true)
    expect(unsafeDocument('text/plain', 'app.JS')).toBe(true)
    expect(unsafeDocument('application/pdf', 'title.pdf')).toBe(false)
    expect(downloadType('text/html', 'notes.html')).toBe('application/octet-stream')
    expect(downloadType('image/svg+xml', 'plan.png')).toBe('application/octet-stream')
    expect(downloadType('application/octet-stream', 'scan.dat')).toBe('application/octet-stream')
    expect(downloadType('application/pdf', 'title.pdf')).toBe('application/pdf')
    expect(downloadType('image/jpeg', 'sketch.jpg')).toBe('image/jpeg')
  })

  it('photos are JPEG, PNG, WebP or HEIC by their bytes only', () => {
    expect(['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/avif', 'image/gif', 'application/pdf'].map(photoType)).toEqual(['image/jpeg', 'image/png', 'image/webp', 'image/heic', null, null, null])
  })
})

describe('upload requests', () => {
  it('names lose folders and control characters', () => {
    expect(cleanFileName('C:\\Users\\jong\\title.pdf')).toBe('title.pdf')
    expect(cleanFileName('/tmp/a\u0000b.jpg')).toBe('ab.jpg')
    expect(cleanFileName('x'.repeat(300)).length).toBe(255)
  })

  it('the body shape', () => {
    expect(uploadRequestOk({ kind: 'photo', fileName: 'a.jpg', bytes: 10, contentType: 'image/jpeg' })).toBe(true)
    expect(uploadRequestOk({ kind: 'document', fileName: 'a', bytes: 1 })).toBe(true)
    expect(uploadRequestOk({ kind: 'video', fileName: 'a', bytes: 1 })).toBe(false)
    expect(uploadRequestOk({ kind: 'photo', fileName: '/', bytes: 1 })).toBe(false)
    expect(uploadRequestOk({ kind: 'photo', fileName: 'a', bytes: 1.5 })).toBe(false)
    expect(uploadRequestOk({ kind: 'photo', fileName: 'a', bytes: 0 })).toBe(false)
  })

  it('copy (part 09)', () => {
    expect(FILE_COPY.tooLarge('big.jpg', 'photo')).toBe('big.jpg is over 15 MB. Try a smaller copy.')
    expect(FILE_COPY.tooLarge('deed.pdf', 'document')).toBe('deed.pdf is over 20 MB. Try a smaller copy.')
    expect(FILE_COPY.notPhoto('a.pdf')).toBe('a.pdf is not a photo the app can read. Use a JPG, PNG, WebP or HEIC file.')
    expect([FILE_COPY.uploaded(['a.pdf']), FILE_COPY.uploaded(['a', 'b']), FILE_COPY.removed(['a.pdf']), FILE_COPY.removed(['a', 'b', 'c'])]).toEqual([
      'Uploaded a.pdf', 'Uploaded 2 files', 'Removed a.pdf', 'Removed 3 files',
    ])
  })
})

describe('CSP (SEC-003)', () => {
  it('allows the storage host for pictures and uploads only', () => {
    const csp = buildCsp({ nonce: 'n', dev: false, https: true, tile: 'https://tile.openstreetmap.org', files: fileOrigin('https://abc.supabase.co/storage/v1/s3') })
    expect(csp).toContain("img-src 'self' data: blob: https://tile.openstreetmap.org https://abc.supabase.co")
    expect(csp).toContain("connect-src 'self' https://abc.supabase.co")
    expect(buildCsp({ nonce: 'n', dev: false, https: true, tile: '', files: '' })).toContain("connect-src 'self';")
    expect(fileOrigin('not a url')).toBe('')
  })
})
