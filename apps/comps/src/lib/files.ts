/**
 * Pure rules for listing files (v2 01 §8, 03 §8, SEC-006): size limits, the real type read from
 * the first bytes, which documents are unsafe to open, and the copy. Shared by the server and,
 * later, the form (L7). No Node or storage imports.
 */

export type FileKind = 'photo' | 'document'
export type PhotoType = 'image/jpeg' | 'image/png' | 'image/webp' | 'image/heic'

export const MAX_BYTES: Record<FileKind, number> = { photo: 15_000_000, document: 20_000_000 }
export const MAX_PHOTOS = 20
export const DOC_SLOTS = ['agreement', 'title', 'taxdec', 'plan', 'other'] as const
export type DocSlot = (typeof DOC_SLOTS)[number]

/** Link lifetimes in seconds (03 §8): upload 10 min, photos 12 h, documents 5 min. */
export const LINK_SECONDS = { upload: 600, photo: 12 * 3600, document: 300 } as const
/**
 * Photo links are the same for 6 hours at a time, so the browser reuses the picture it has instead
 * of downloading it again: they are signed as if at the start of the period, and so have 6 to 12
 * hours left. The browser keeps a photo (privately) for as long. Keep it under `LINK_SECONDS.photo`.
 */
export const PHOTO_PERIOD_SECONDS = 6 * 3600
/** The start, in ms, of the period that `at` (server time, ms) falls in. */
export const photoPeriod = (at: number) => Math.floor(at / (PHOTO_PERIOD_SECONDS * 1000)) * PHOTO_PERIOD_SECONDS * 1000
/** Unclaimed uploads are swept after 24 hours (03 §8.1 step 4). */
export const UPLOAD_TTL_MS = 24 * 3600 * 1000
/** Upload link requests per minute per account (SEC-007). */
export const UPLOADS_PER_MINUTE = 60
/** HEIC goes through a WASM decoder (P35); bigger pictures are refused. */
export const HEIC_MAX_PIXELS = 20_000_000

export const FILE_COPY = {
  tooLarge: (name: string, kind: FileKind) => `${name} is over ${kind === 'photo' ? 15 : 20} MB. Try a smaller copy.`,
  notPhoto: (name: string) => `${name} is not a photo the app can read. Use a JPG, PNG, WebP or HEIC file.`,
  maxPhotos: 'A listing can have up to 20 photos.',
  notUploaded: 'That file did not finish uploading. Try again.',
  uploadGone: 'That upload has expired. Add the file again.',
  storageOff: 'Files cannot be uploaded yet. File storage is not set up.',
  uploaded: (names: string[]) => (names.length === 1 ? `Uploaded ${names[0]}` : `Uploaded ${names.length} files`),
  removed: (names: string[]) => (names.length === 1 ? `Removed ${names[0]}` : `Removed ${names.length} files`),
}

/** The name as the user sees it: no folder part, no control characters, at most 255 characters. */
export function cleanFileName(raw: string): string {
  const base = raw.split(/[\\/]/).pop() ?? ''
  return base.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 255)
}

const ascii = (b: Uint8Array, from: number, to: number) => String.fromCharCode(...b.subarray(from, to))
const starts = (b: Uint8Array, sig: number[], at = 0) => sig.every((x, i) => b[at + i] === x)

const HEIC_BRANDS = new Set(['heic', 'heix', 'hevc', 'hevx', 'heim', 'heis', 'hevm', 'hevs'])

/** The file's real type from its first bytes (512 are plenty); `application/octet-stream` when unknown. */
export function sniff(b: Uint8Array): string {
  if (starts(b, [0xff, 0xd8, 0xff])) return 'image/jpeg'
  if (starts(b, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'image/png'
  if (ascii(b, 0, 4) === 'RIFF' && ascii(b, 8, 12) === 'WEBP') return 'image/webp'
  if (ascii(b, 4, 8) === 'ftyp') {
    const major = ascii(b, 8, 12)
    const size = Math.min(b.length, ((b[0] << 24) | (b[1] << 16) | (b[2] << 8) | b[3]) >>> 0 || 32)
    const brands = [major]
    for (let i = 16; i + 4 <= size; i += 4) brands.push(ascii(b, i, i + 4))
    if (brands.some((x) => HEIC_BRANDS.has(x))) return 'image/heic'
    if (brands.includes('avif') || brands.includes('avis')) return 'image/avif'
    if (brands.includes('mif1') || brands.includes('msf1')) return 'image/heif'
    return 'video/mp4'
  }
  if (ascii(b, 0, 4) === 'GIF8') return 'image/gif'
  if (ascii(b, 0, 5) === '%PDF-') return 'application/pdf'
  if (starts(b, [0x50, 0x4b, 0x03, 0x04]) || starts(b, [0x50, 0x4b, 0x05, 0x06])) return 'application/zip'
  if (starts(b, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])) return 'application/x-ole-storage'
  if (ascii(b, 0, 2) === 'MZ') return 'application/x-msdownload'
  if (starts(b, [0x7f, 0x45, 0x4c, 0x46])) return 'application/x-elf'
  if ([[0xfe, 0xed, 0xfa, 0xce], [0xfe, 0xed, 0xfa, 0xcf], [0xcf, 0xfa, 0xed, 0xfe], [0xce, 0xfa, 0xed, 0xfe], [0xca, 0xfe, 0xba, 0xbe]].some((s) => starts(b, s)))
    return 'application/x-mach-binary'
  if (ascii(b, 0, 2) === '#!') return 'text/x-script'
  // Text: look past a byte-order mark and white space for markup.
  const head = new TextDecoder('utf-8', { fatal: false }).decode(b.subarray(0, 512)).replace(/^﻿/, '').trimStart().toLowerCase()
  if (head.startsWith('<svg') || (head.startsWith('<?xml') && head.includes('<svg'))) return 'image/svg+xml'
  if (/^<(!doctype html|html|head|body|script|iframe)\b/.test(head)) return 'text/html'
  if (head.startsWith('<?xml')) return 'application/xml'
  if (b.length && !/[\u0000-\u0008\u000e-\u001a\u001c-\u001f]/.test(new TextDecoder().decode(b.subarray(0, 512)))) return 'text/plain'
  return 'application/octet-stream'
}

const UNSAFE_TYPES = new Set(['application/x-msdownload', 'application/x-elf', 'application/x-mach-binary', 'text/x-script', 'image/svg+xml', 'text/html', 'application/xml', 'application/octet-stream'])
const UNSAFE_EXT = /\.(exe|com|scr|msi|bat|cmd|ps1|psm1|vbs|vbe|js|mjs|cjs|jse|wsf|wsh|hta|jar|apk|app|dmg|sh|bash|zsh|py|pl|rb|php|html?|xhtml|shtml|svgz?|xml|xsl|swf|lnk|reg|dll)$/i

/**
 * A document that could run or render (01 §8): an executable or script by its first bytes or its
 * name, markup, or a type we could not tell. It is still kept, but always served as
 * `application/octet-stream` with `Content-Disposition: attachment`.
 */
export const unsafeDocument = (detectedType: string, fileName: string) => UNSAFE_TYPES.has(detectedType) || UNSAFE_EXT.test(fileName)

/** The type a document link answers with. */
export const downloadType = (detectedType: string, fileName: string) => (unsafeDocument(detectedType, fileName) ? 'application/octet-stream' : detectedType)

/** The photo types the app accepts, by their first bytes. */
export const photoType = (detected: string): PhotoType | null =>
  detected === 'image/jpeg' || detected === 'image/png' || detected === 'image/webp' || detected === 'image/heic' ? detected : null

/** Body of `POST /api/uploads`: shape only (400 when wrong). */
export function uploadRequestOk(b: { kind?: unknown; fileName?: unknown; bytes?: unknown; contentType?: unknown }): boolean {
  return (
    (b.kind === 'photo' || b.kind === 'document') &&
    typeof b.fileName === 'string' &&
    b.fileName.length <= 1000 &&
    cleanFileName(b.fileName).length > 0 &&
    typeof b.bytes === 'number' &&
    Number.isInteger(b.bytes) &&
    b.bytes > 0 &&
    (b.contentType === undefined || b.contentType === null || (typeof b.contentType === 'string' && b.contentType.length <= 200))
  )
}

/** A random upload id (the storage name part): never guessable (P20). */
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
