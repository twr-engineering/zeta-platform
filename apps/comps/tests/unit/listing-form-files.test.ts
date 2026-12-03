import { describe, expect, it } from 'vitest'

import { NO_FILES, addedText, filesBody, filesChanged, filesFromSaved, movePhoto, photoRoom, removeDoc, removePhoto, uploading, type FilesState } from '@/lib/listings/formFiles'

// v2 PRD 06b §7.1, §9, §11.3: files in the listing form.
const saved = filesFromSaved(
  [
    { id: 1, urls: { 400: 'u1' } },
    { id: 2, urls: { 400: 'u2' } },
  ],
  [{ id: 9, slot: 'agreement', fileName: 'ats.pdf', uploadedOn: '2026-11-01' }],
)
const UP = '11111111-1111-4111-8111-111111111111'

describe('form files', () => {
  it('sends nothing when nothing changed', () => {
    expect(filesBody(saved, saved)).toEqual({})
    expect(filesChanged(saved, saved)).toBe(false)
  })
  it('sends the full order with new uploads and the removed photo ids', () => {
    let s: FilesState = { ...saved, photos: [...saved.photos, { key: 'n', id: null, uploadId: UP, url: 'x', name: 'a.jpg', state: 'ok' }] }
    s = { ...s, photos: movePhoto(s.photos, 2, 0) }
    s = removePhoto(s, 'p2')
    expect(filesBody(s, saved)).toEqual({ photos: { order: [UP, 1], remove: [2] } })
    expect(filesChanged(s, saved)).toBe(true)
  })
  it('leaves out failed and running uploads, and waits for running ones', () => {
    const s: FilesState = { ...NO_FILES, photos: [{ key: 'a', id: null, uploadId: null, url: null, name: 'a', state: 'up' }, { key: 'b', id: null, uploadId: null, url: null, name: 'b', state: 'fail' }] }
    expect(filesBody(s, NO_FILES)).toEqual({})
    expect(uploading(s)).toBe(true)
  })
  it('adds new documents with their slot and removes saved ones', () => {
    const s = removeDoc({ ...saved, docs: [...saved.docs, { key: 'n', id: null, uploadId: UP, slot: 'title', fileName: 'tct.pdf', uploadedOn: null, state: 'ok' }] }, 'd9')
    expect(filesBody(s, saved)).toEqual({ documents: { add: [{ uploadId: UP, slot: 'title' }], remove: [9] } })
  })
  it('keeps to 20 photos (LF-043)', () => {
    expect(photoRoom(18, 5)).toBe(2)
    expect(photoRoom(20, 1)).toBe(0)
  })
  it('words the documents toast (06b §9)', () => {
    expect(addedText(['a.pdf'], [])).toBe('Added a.pdf')
    expect(addedText(['a.pdf', 'b.pdf'], [])).toBe('Added 2 files')
    expect(addedText(['a.pdf'], ['big.pdf'])).toBe('Added a.pdf. big.pdf is over 20 MB and was left out.')
    expect(addedText([], ['big.pdf'])).toBe('big.pdf is over 20 MB. Try a smaller copy.')
  })
})
