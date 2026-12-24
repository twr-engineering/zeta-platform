/**
 * File storage for listing photos and documents (v2 01 §8, 03 §8; PLATFORM.md P35): any
 * S3-compatible store, reached only from the server. Production is Supabase Storage on the Lead
 * Magnet project through its S3 endpoint with storage-only keys; local development and the tests
 * use MinIO (`.local/minio.sh`). The browser only ever sees short-lived signed links.
 * Not `server-only`, so scripts and db tests can import it.
 */
import {
  CreateBucketCommand,
  DeleteObjectsCommand,
  GetObjectCommand,
  HeadBucketCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3'
import { getSignedUrl } from '@aws-sdk/s3-request-presigner'

import { LINK_SECONDS, PHOTO_PERIOD_SECONDS, photoPeriod } from './files'

export type BucketKind = 'photos' | 'documents'

type Config = { endpoint: string; region: string; accessKeyId: string; secretAccessKey: string; photos: string; documents: string }

function config(): Config | null {
  const e = process.env
  if (!e.STORAGE_S3_ENDPOINT || !e.STORAGE_S3_ACCESS_KEY_ID || !e.STORAGE_S3_SECRET_ACCESS_KEY) return null
  return {
    endpoint: e.STORAGE_S3_ENDPOINT,
    region: e.STORAGE_S3_REGION || 'ap-southeast-1',
    accessKeyId: e.STORAGE_S3_ACCESS_KEY_ID,
    secretAccessKey: e.STORAGE_S3_SECRET_ACCESS_KEY,
    photos: e.STORAGE_PHOTOS_BUCKET || 'comps-photos',
    documents: e.STORAGE_DOCS_BUCKET || 'comps-documents',
  }
}

/** True when the storage variables are set; without them the file routes answer 503. */
export const storageConfigured = () => config() !== null

let cached: { key: string; client: S3Client } | null = null

function client(c: Config): S3Client {
  const key = `${c.endpoint}|${c.region}|${c.accessKeyId}`
  if (cached?.key === key) return cached.client
  const s3 = new S3Client({
    endpoint: c.endpoint,
    region: c.region,
    credentials: { accessKeyId: c.accessKeyId, secretAccessKey: c.secretAccessKey },
    // Supabase's S3 layer and MinIO address buckets by path, not by subdomain.
    forcePathStyle: true,
    // No checksum query parameters on presigned PUTs: the browser's plain PUT could not match them.
    requestChecksumCalculation: 'WHEN_REQUIRED',
    responseChecksumValidation: 'WHEN_REQUIRED',
  })
  cached = { key, client: s3 }
  return s3
}

function need(): { c: Config; s3: S3Client } {
  const c = config()
  if (!c) throw new Error('File storage is not configured (STORAGE_S3_* variables)')
  return { c, s3: client(c) }
}

const bucketOf = (c: Config, kind: BucketKind) => (kind === 'photos' ? c.photos : c.documents)

/** The storage origin, for the Content-Security-Policy (`img-src`, `connect-src`); '' when unset. */
export function storageOrigin(): string {
  const c = config()
  if (!c) return ''
  try {
    return new URL(c.endpoint).origin
  } catch {
    return ''
  }
}

/**
 * A signed PUT link. `bytes` is signed as Content-Length, so the store refuses a body of any
 * other size (the confirm step checks the stored size again).
 */
export async function presignPut(kind: BucketKind, key: string, o: { bytes: number; expiresIn: number }): Promise<string> {
  const { c, s3 } = need()
  return getSignedUrl(s3, new PutObjectCommand({ Bucket: bucketOf(c, kind), Key: key, ContentLength: o.bytes }), {
    expiresIn: o.expiresIn,
    signableHeaders: new Set(['content-length']),
  })
}

/**
 * A signed GET link. `download` makes the store answer `Content-Disposition: attachment` with the
 * file name; `contentType` overrides the stored type (unsafe documents go as octet-stream);
 * `cacheControl` is the `Cache-Control` the store answers with.
 * `signingDate` is for photo links (`presignPhoto`) and tests of expiry.
 */
export async function presignGet(
  kind: BucketKind,
  key: string,
  o: { expiresIn: number; download?: string; contentType?: string; cacheControl?: string; signingDate?: Date },
): Promise<string> {
  const { c, s3 } = need()
  return getSignedUrl(
    s3,
    new GetObjectCommand({
      Bucket: bucketOf(c, kind),
      Key: key,
      ...(o.download ? { ResponseContentDisposition: attachment(o.download) } : {}),
      ...(o.contentType ? { ResponseContentType: o.contentType } : {}),
      ...(o.cacheControl ? { ResponseCacheControl: o.cacheControl } : {}),
    }),
    { expiresIn: o.expiresIn, ...(o.signingDate ? { signingDate: o.signingDate } : {}) },
  )
}

/**
 * A photo link for the team app: the same address for a whole period (`photoPeriod`), and the
 * browser may keep the picture (never a shared cache). Photo files never change under their key.
 * The setting is part of the signed address, so it must stay a fixed text.
 */
export const presignPhoto = (key: string): Promise<string> =>
  presignGet('photos', key, {
    expiresIn: LINK_SECONDS.photo,
    cacheControl: `private, max-age=${PHOTO_PERIOD_SECONDS}, immutable`,
    signingDate: new Date(photoPeriod(Date.now())),
  })

/** `attachment; filename="…"; filename*=UTF-8''…` with the name made safe for a header. */
export function attachment(name: string): string {
  const ascii = name.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_')
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`
}

/** The stored size, or null when the object is not there. */
export async function headSize(kind: BucketKind, key: string): Promise<number | null> {
  const { c, s3 } = need()
  try {
    const r = await s3.send(new HeadObjectCommand({ Bucket: bucketOf(c, kind), Key: key }))
    return r.ContentLength ?? null
  } catch (e) {
    if (status(e) === 404) return null
    throw e
  }
}

/** The object's bytes, or null when it is not there. */
export async function getBytes(kind: BucketKind, key: string): Promise<Buffer | null> {
  const { c, s3 } = need()
  try {
    const r = await s3.send(new GetObjectCommand({ Bucket: bucketOf(c, kind), Key: key }))
    return r.Body ? Buffer.from(await r.Body.transformToByteArray()) : null
  } catch (e) {
    if (status(e) === 404) return null
    throw e
  }
}

export async function putBytes(kind: BucketKind, key: string, body: Buffer, contentType: string): Promise<void> {
  const { c, s3 } = need()
  await s3.send(new PutObjectCommand({ Bucket: bucketOf(c, kind), Key: key, Body: body, ContentType: contentType }))
}

/** Deletes objects; a missing one is not an error (safe to run twice). */
export async function deleteKeys(kind: BucketKind, keys: string[]): Promise<void> {
  const { c, s3 } = need()
  for (let i = 0; i < keys.length; i += 1000) {
    const part = keys.slice(i, i + 1000)
    if (!part.length) continue
    const r = await s3.send(new DeleteObjectsCommand({ Bucket: bucketOf(c, kind), Delete: { Objects: part.map((Key) => ({ Key })), Quiet: true } }))
    if (r.Errors?.length) throw new Error(`storage delete failed for ${r.Errors.length} object(s): ${r.Errors[0].Code}`)
  }
}

/** Every key under a prefix (the orphan sweep and tests). */
export async function listKeys(kind: BucketKind, prefix = ''): Promise<string[]> {
  const { c, s3 } = need()
  const out: string[] = []
  let token: string | undefined
  do {
    const r = await s3.send(new ListObjectsV2Command({ Bucket: bucketOf(c, kind), Prefix: prefix, ContinuationToken: token }))
    for (const o of r.Contents ?? []) if (o.Key) out.push(o.Key)
    token = r.IsTruncated ? r.NextContinuationToken : undefined
  } while (token)
  return out
}

/** Makes both buckets when missing. Local and test stores only: production buckets are made by hand. */
export async function ensureBuckets(): Promise<void> {
  const { c, s3 } = need()
  const host = new URL(c.endpoint).hostname
  if (host !== '127.0.0.1' && host !== 'localhost') throw new Error('ensureBuckets is for a local store only')
  for (const Bucket of [c.photos, c.documents]) {
    try {
      await s3.send(new HeadBucketCommand({ Bucket }))
    } catch (e) {
      if (status(e) !== 404) throw e
      await s3.send(new CreateBucketCommand({ Bucket }))
    }
  }
}

const status = (e: unknown) => (e as { $metadata?: { httpStatusCode?: number } })?.$metadata?.httpStatusCode
