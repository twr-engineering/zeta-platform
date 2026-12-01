/**
 * Photo work for the upload confirm step (v2 03 §8.1, SEC-006, P35): decode with `sharp` (HEIC
 * through the WASM libheif decoder, because sharp's prebuilt binaries cannot decode HEVC), turn
 * it upright, and make a stripped full-size copy plus the 400, 1200 and 2000 px WebP sizes. Every
 * output is re-encoded without metadata, so location and camera data are gone. Not
 * `server-only`, so db tests can import it.
 */
import decodeHeic from 'heic-decode'
import sharp from 'sharp'

import { HEIC_MAX_PIXELS, type PhotoType } from './files'

export const PHOTO_WIDTHS = [400, 1200, 2000] as const
export type PhotoWidth = (typeof PHOTO_WIDTHS)[number]

export type MadePhoto = {
  width: number
  height: number
  original: { body: Buffer; contentType: string; ext: string }
  sizes: Record<PhotoWidth, Buffer>
}

/** Pictures bigger than this are refused before decoding (raw pixels stay under 200 MB). */
const MAX_PIXELS = 50_000_000

/** Null when the file does not decode as a photo. */
export async function makePhoto(buf: Buffer, type: PhotoType): Promise<MadePhoto | null> {
  let img: sharp.Sharp
  try {
    if (type === 'image/heic') {
      const d = await decodeHeic({ buffer: buf })
      if (!d.width || !d.height || d.width * d.height > HEIC_MAX_PIXELS) return null
      img = sharp(Buffer.from(d.data.buffer, d.data.byteOffset, d.data.byteLength), { raw: { width: d.width, height: d.height, channels: 4 } })
    } else {
      img = sharp(buf, { limitInputPixels: MAX_PIXELS, failOn: 'error' })
      const meta = await img.metadata()
      const fmt = { 'image/jpeg': 'jpeg', 'image/png': 'png', 'image/webp': 'webp' }[type]
      if (meta.format !== fmt || !meta.width || !meta.height) return null
    }
    // Upright by the EXIF orientation, then drop every tag (sharp writes no metadata by default).
    // Decoded once to raw pixels; each output starts from them.
    const upright = await img.rotate().raw().toBuffer({ resolveWithObject: true })
    const { width, height, channels } = upright.info
    const base = () => sharp(upright.data, { raw: { width, height, channels } })
    const original =
      type === 'image/png'
        ? { body: await base().png({ compressionLevel: 9 }).toBuffer(), contentType: 'image/png', ext: 'png' }
        : type === 'image/webp'
          ? { body: await base().webp({ quality: 90 }).toBuffer(), contentType: 'image/webp', ext: 'webp' }
          : { body: await base().flatten({ background: '#ffffff' }).jpeg({ quality: 90, mozjpeg: true }).toBuffer(), contentType: 'image/jpeg', ext: 'jpg' }
    const sizes = {} as Record<PhotoWidth, Buffer>
    for (const w of PHOTO_WIDTHS) sizes[w] = await base().resize({ width: w, withoutEnlargement: true }).webp({ quality: 80 }).toBuffer()
    return { width, height, original, sizes }
  } catch {
    return null
  }
}

/** Storage keys of one photo's files, under its upload id. */
export const photoKeys = (uuid: string, ext: string) => ({
  original: `photos/${uuid}/original.${ext}`,
  400: `photos/${uuid}/w400.webp`,
  1200: `photos/${uuid}/w1200.webp`,
  2000: `photos/${uuid}/w2000.webp`,
})
