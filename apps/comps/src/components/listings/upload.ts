'use client'

import { FILE_COPY, type FileKind } from '@/lib/files'
import { api } from '@/lib/store'

export type Uploaded = { ok: true; uploadId: string; previewUrl: string | null } | { ok: false; message: string }

/**
 * One file through the upload flow (v2 03 §8): a signed upload link, the PUT straight to storage,
 * then the server's confirm (type check; photos made into their sizes). The file is only kept on
 * the listing when a save or the panel attaches it.
 */
export async function uploadFile(kind: FileKind, file: File): Promise<Uploaded> {
  const start = await api<{ uploadId: string; uploadUrl: string }>('/api/uploads', 'POST', { kind, fileName: file.name, bytes: file.size, contentType: file.type || null })
  if (!start.ok) return { ok: false, message: start.status === 503 ? FILE_COPY.storageOff : (start.message ?? FILE_COPY.notUploaded) }
  try {
    const put = await fetch(start.data.uploadUrl, { method: 'PUT', body: file })
    if (!put.ok) throw new Error(String(put.status))
  } catch {
    return { ok: false, message: FILE_COPY.notUploaded }
  }
  const conf = await api<{ previewUrl?: string }>(`/api/uploads/${start.data.uploadId}/confirm`, 'POST')
  if (!conf.ok) return { ok: false, message: conf.message ?? FILE_COPY.notUploaded }
  return { ok: true, uploadId: start.data.uploadId, previewUrl: conf.data.previewUrl ?? null }
}
