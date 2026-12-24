/**
 * Photos and documents in the listing form (v2 PRD 06b §7.1, §9): what the form holds while files
 * upload, and what a save sends (`photos: { order, remove }`, `documents: { add, remove }`, part
 * 03 §5). Nothing is kept on the listing until the save. Pure.
 */
import { MAX_PHOTOS, type DocSlot } from '../files'

export type UpState = 'up' | 'ok' | 'fail'

/** A photo tile: a saved photo (`id`) or a new upload (`uploadId` once confirmed). */
export type FPhoto = { key: string; id: number | null; uploadId: string | null; url: string | null; name: string; state: UpState; message?: string }
/** A document row: a saved document (`id`) or a new upload. */
export type FDoc = { key: string; id: number | null; uploadId: string | null; slot: DocSlot; fileName: string; uploadedOn: string | null; state: UpState; message?: string }

export type FilesState = { photos: FPhoto[]; docs: FDoc[]; removedPhotos: number[]; removedDocs: number[] }
export const NO_FILES: FilesState = { photos: [], docs: [], removedPhotos: [], removedDocs: [] }

/** Saved photos and documents as the form's (06b §13). */
export function filesFromSaved(photos: readonly { id: number; urls: Record<number, string> }[], docs: readonly { id: number; slot: DocSlot; fileName: string; uploadedOn: string }[]): FilesState {
  return {
    photos: photos.map((p, i) => ({ key: `p${p.id}`, id: p.id, uploadId: null, url: p.urls[400] ?? null, name: `Photo ${i + 1}`, state: 'ok' })),
    docs: docs.map((d) => ({ key: `d${d.id}`, id: d.id, uploadId: null, slot: d.slot, fileName: d.fileName, uploadedOn: d.uploadedOn, state: 'ok' })),
    removedPhotos: [],
    removedDocs: [],
  }
}

/** New links for photos already in the form, by tile key. Order, uploads and removals stay as they are. */
export const withPhotoLinks = (s: FilesState, urls: ReadonlyMap<string, string>): FilesState => ({
  ...s,
  photos: s.photos.map((p) => (urls.has(p.key) ? { ...p, url: urls.get(p.key)! } : p)),
})

const photoOrder = (s: FilesState) => s.photos.filter((p) => p.state === 'ok').map((p) => p.id ?? p.uploadId!)

/** Has anything changed since the form opened? (the leave guard, the PATCH) */
export function filesChanged(s: FilesState, loaded: FilesState): boolean {
  return (
    JSON.stringify(photoOrder(s)) !== JSON.stringify(photoOrder(loaded)) ||
    s.removedPhotos.length > 0 ||
    s.removedDocs.length > 0 ||
    s.docs.some((d) => d.id === null && d.state === 'ok')
  )
}

/** Any upload still running: saving waits for it. */
export const uploading = (s: FilesState) => s.photos.some((p) => p.state === 'up') || s.docs.some((d) => d.state === 'up')

/** The listing input's files (03 §5); nothing when nothing changed. Failed uploads are left out. */
export function filesBody(s: FilesState, loaded: FilesState): { photos?: { order: (number | string)[]; remove?: number[] }; documents?: { add?: { uploadId: string; slot: DocSlot }[]; remove?: number[] } } {
  const out: ReturnType<typeof filesBody> = {}
  const order = photoOrder(s)
  if (JSON.stringify(order) !== JSON.stringify(photoOrder(loaded)) || s.removedPhotos.length) out.photos = { order, ...(s.removedPhotos.length ? { remove: s.removedPhotos } : {}) }
  const add = s.docs.filter((d) => d.id === null && d.state === 'ok').map((d) => ({ uploadId: d.uploadId!, slot: d.slot }))
  if (add.length || s.removedDocs.length) out.documents = { ...(add.length ? { add } : {}), ...(s.removedDocs.length ? { remove: s.removedDocs } : {}) }
  return out
}

/** How many of `picked` fit under the 20-photo limit (LF-043). */
export const photoRoom = (have: number, picked: number) => Math.max(0, Math.min(picked, MAX_PHOTOS - have))

/** Moves one photo to a new index (drag, Move earlier or later, Make cover). */
export function movePhoto(list: readonly FPhoto[], from: number, to: number): FPhoto[] {
  const out = [...list]
  const [p] = out.splice(from, 1)
  out.splice(Math.max(0, Math.min(out.length, to)), 0, p)
  return out
}

/** Removes a photo; a saved one is remembered for the save. */
export function removePhoto(s: FilesState, key: string): FilesState {
  const p = s.photos.find((x) => x.key === key)
  if (!p) return s
  return { ...s, photos: s.photos.filter((x) => x.key !== key), removedPhotos: p.id !== null ? [...s.removedPhotos, p.id] : s.removedPhotos }
}

export function removeDoc(s: FilesState, key: string): FilesState {
  const d = s.docs.find((x) => x.key === key)
  if (!d) return s
  return { ...s, docs: s.docs.filter((x) => x.key !== key), removedDocs: d.id !== null ? [...s.removedDocs, d.id] : s.removedDocs }
}

/** "Added {name}" / "Added {n} files", with the over-20 MB sentence when some were left out (06b §9). */
export function addedText(names: readonly string[], big: readonly string[]): string {
  const added = names.length === 1 ? `Added ${names[0]}` : `Added ${names.length} files`
  if (!big.length) return added
  if (!names.length) return big.length === 1 ? `${big[0]} is over 20 MB. Try a smaller copy.` : `${big.length} files are over 20 MB and were left out.`
  return names.length === 1 && big.length === 1 ? `${added}. ${big[0]} is over 20 MB and was left out.` : `${added}. ${big.length} file${big.length === 1 ? ' is' : 's are'} over 20 MB and ${big.length === 1 ? 'was' : 'were'} left out.`
}
