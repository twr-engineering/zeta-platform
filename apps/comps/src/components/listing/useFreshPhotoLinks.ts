'use client'

import { useEffect, useRef, type Dispatch, type SetStateAction } from 'react'

import type { PhotoJSON } from '@/lib/data-files'
import { withPhotoLinks, type FilesState } from '@/lib/listings/formFiles'
import { api, keepTrying, passing, useData } from '@/lib/store'

/**
 * A form left open: new links for its photos when the period they were signed in is over
 * (`photosFrom` in the store), so they still show after 12 hours. Saved photos are asked for by
 * listing, new uploads by confirming them again, which answers the same upload with a new link.
 * Only the links change; what could not be had keeps its old link.
 */
export function useFreshPhotoLinks(id: number | null, files: FilesState, setFiles: Dispatch<SetStateAction<FilesState>>) {
  const from = useData((s) => s.photosFrom)
  const seen = useRef(from)
  const photos = useRef(files.photos)
  useEffect(() => {
    photos.current = files.photos
  })
  useEffect(() => {
    // 0 is "not loaded yet": the form's own first load brings links of the current period.
    const first = seen.current === 0
    if (seen.current === from) return
    seen.current = from
    if (first) return
    const ok = photos.current.filter((p) => p.state === 'ok')
    if (!ok.length) return
    let dead = false
    const left = new Set(ok.map((p) => p.key))
    // Asks again only for what failed in passing (offline, a server blip).
    const stop = keepTrying(async () => {
      const todo = ok.filter((p) => left.has(p.key))
      const urls = new Map<string, string>()
      const saved = todo.filter((p) => p.id !== null)
      if (id !== null && saved.length) {
        const res = await api<{ photos: PhotoJSON[] }>(`/api/listings/${id}/photos/links`, 'GET')
        if (res.ok)
          for (const p of saved) {
            const url = res.data.photos.find((x) => x.id === p.id)?.urls[400]
            if (url) urls.set(p.key, url)
          }
        if (!passing(res)) for (const p of saved) left.delete(p.key)
      }
      await Promise.all(
        todo
          .filter((p) => p.uploadId)
          .map(async (p) => {
            const res = await api<{ previewUrl?: string }>(`/api/uploads/${p.uploadId}/confirm`, 'POST')
            if (res.ok && res.data.previewUrl) urls.set(p.key, res.data.previewUrl)
            if (!passing(res)) left.delete(p.key)
          }),
      )
      if (!dead && urls.size) setFiles((s) => withPhotoLinks(s, urls))
      return dead || left.size === 0
    })
    return () => {
      dead = true
      stop()
    }
  }, [from, id, setFiles])
}
