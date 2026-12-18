'use client'

import { useEffect, useRef, useState, type Dispatch, type KeyboardEvent, type SetStateAction } from 'react'

import { useConfirm } from '@/components/Confirm'
import { Icon } from '@/components/Icon'
import { useToast } from '@/components/Toast'
import { uploadFile } from '@/components/listings/upload'
import { FILE_COPY, MAX_BYTES, MAX_PHOTOS, type DocSlot } from '@/lib/files'
import { fmtDate } from '@/lib/format'
import { addedText, movePhoto, photoRoom, removeDoc, removePhoto, type FilesState, type FPhoto } from '@/lib/listings/formFiles'

type Set = Dispatch<SetStateAction<FilesState>>
let seq = 0
const newKey = (p: string) => `${p}n${++seq}`

/**
 * Step 4 photos (06b §7.1): pick or drop files and each uploads at once (a ring until confirmed, a
 * red tile with "Try again" when it fails); the first is the cover; "⋯" menus, drag to reorder,
 * "Remove all". Nothing is kept on the listing until the form is saved.
 */
export function PhotosField({ files, setFiles }: { files: FilesState; setFiles: Set }) {
  const toast = useToast()
  const input = useRef<HTMLInputElement>(null)
  const [drag, setDrag] = useState<number | null>(null)
  const [over, setOver] = useState<number | null>(null)
  const [dropping, setDropping] = useState(false)
  const raw = useRef(new Map<string, File>())
  const photos = files.photos

  const send = async (key: string, file: File) => {
    const r = await uploadFile('photo', file)
    setFiles((s) => ({
      ...s,
      photos: s.photos.map((p) => (p.key !== key ? p : r.ok ? { ...p, state: 'ok', uploadId: r.uploadId, url: r.previewUrl } : { ...p, state: 'fail', message: r.message })),
    }))
    if (r.ok) raw.current.delete(key)
    else toast(r.message)
  }

  const add = (list: File[]) => {
    if (!list.length) return
    const room = photoRoom(photos.length, list.length)
    const big = list.filter((f) => f.size > MAX_BYTES.photo)
    for (const f of big) toast(FILE_COPY.tooLarge(f.name, 'photo'))
    const take = list.filter((f) => f.size <= MAX_BYTES.photo).slice(0, room)
    if (list.length - big.length > room) toast(`A listing can have up to ${MAX_PHOTOS} photos. The first ${MAX_PHOTOS} were added.`)
    const fresh: FPhoto[] = take.map((f) => ({ key: newKey('p'), id: null, uploadId: null, url: null, name: f.name, state: 'up' }))
    fresh.forEach((p, i) => raw.current.set(p.key, take[i]))
    setFiles((s) => ({ ...s, photos: [...s.photos, ...fresh] }))
    fresh.forEach((p, i) => void send(p.key, take[i]))
  }

  const move = (from: number, to: number, why: 'cover' | 'moved') => {
    if (from === to) return
    setFiles((s) => ({ ...s, photos: movePhoto(s.photos, from, to) }))
    toast(to === 0 || from === 0 ? 'Cover photo changed' : why === 'cover' ? 'Cover photo changed' : 'Photo moved')
  }

  return (
    <div className="lfph" id="lfPhotos">
      {photos.length === 0 ? (
        <div
          className={'lfdrop' + (dropping ? ' over' : '')}
          onDragOver={(e) => {
            e.preventDefault()
            setDropping(true)
          }}
          onDragLeave={() => setDropping(false)}
          onDrop={(e) => {
            e.preventDefault()
            setDropping(false)
            add([...e.dataTransfer.files])
          }}
        >
          <Icon name="camera" />
          <strong>Drag photos here</strong>
          <span>
            or{' '}
            <button type="button" className="link" id="lfAddPhotos" onClick={() => input.current?.click()}>
              add photos
            </button>
            . The first photo becomes the cover.
          </span>
        </div>
      ) : (
        <>
          <ul
            className="lfgridph"
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              if (e.dataTransfer.files.length) {
                e.preventDefault()
                add([...e.dataTransfer.files])
              }
            }}
          >
            {photos.map((p, i) => (
              <li
                key={p.key}
                className={'lfphoto' + (drag === i ? ' dragging' : '') + (over === i && drag !== null && drag !== i ? ' target' : '') + (p.state === 'fail' ? ' fail' : '')}
                draggable={p.state === 'ok'}
                data-key={p.key}
                onDragStart={(e) => {
                  setDrag(i)
                  e.dataTransfer.effectAllowed = 'move'
                }}
                onDragEnter={() => setOver(i)}
                onDragEnd={() => {
                  setDrag(null)
                  setOver(null)
                }}
                onDrop={(e) => {
                  if (drag === null) return
                  e.preventDefault()
                  e.stopPropagation()
                  move(drag, i, 'moved')
                  setDrag(null)
                  setOver(null)
                }}
              >
                {p.url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={p.url} alt={`Photo ${i + 1}`} />
                ) : (
                  <span className="lfphbox" aria-label={p.state === 'up' ? `Uploading ${p.name}` : undefined}>
                    {p.state === 'up' && <span className="ring" aria-hidden="true" />}
                  </span>
                )}
                {i === 0 && p.state === 'ok' && <span className="lfcover">Cover</span>}
                {p.state === 'fail' && (
                  <span className="lfphfail">
                    <span className="n" title={p.name}>
                      {p.name}
                    </span>
                    <button
                      type="button"
                      className="btn sm"
                      aria-label={`Try again ${p.name}`}
                      onClick={() => {
                        const file = raw.current.get(p.key)
                        if (!file) return
                        setFiles((s) => ({ ...s, photos: s.photos.map((x) => (x.key === p.key ? { ...x, state: 'up' } : x)) }))
                        void send(p.key, file)
                      }}
                    >
                      Try again
                    </button>
                    <button type="button" className="btn sm" aria-label={`Remove ${p.name}`} onClick={() => setFiles((s) => removePhoto(s, p.key))}>
                      Remove
                    </button>
                  </span>
                )}
                {p.state === 'ok' && (
                  <PhotoMenu
                    i={i}
                    n={photos.length}
                    onCover={() => move(i, 0, 'cover')}
                    onEarlier={() => move(i, i - 1, 'moved')}
                    onLater={() => move(i, i + 1, 'moved')}
                    onRemove={() => {
                      setFiles((s) => removePhoto(s, p.key))
                      toast('Photo removed')
                    }}
                  />
                )}
              </li>
            ))}
            {photos.length < MAX_PHOTOS && (
              <li className="lfphoto addtile">
                <button type="button" id="lfAddPhotos" onClick={() => input.current?.click()}>
                  + Add photos
                </button>
              </li>
            )}
          </ul>
          <p className="muted lfsmall">
            {photos.length} photo{photos.length === 1 ? '' : 's'}. Drag to reorder; the first one is the cover.{' '}
            <button type="button" className="link" id="lfRemoveAll" onClick={() => setFiles((s) => s.photos.reduce((acc, p) => removePhoto(acc, p.key), s))}>
              Remove all
            </button>
          </p>
        </>
      )}
      <input
        ref={input}
        type="file"
        multiple
        hidden
        accept="image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif"
        data-testid="photoInput"
        onChange={(e) => {
          const list = [...(e.target.files ?? [])]
          e.target.value = ''
          add(list)
        }}
      />
    </div>
  )
}

/** A photo's "⋯" menu (06b §7.1): Escape closes it and returns focus; a click outside closes it. */
function PhotoMenu({ i, n, onCover, onEarlier, onLater, onRemove }: { i: number; n: number; onCover: () => void; onEarlier: () => void; onLater: () => void; onRemove: () => void }) {
  const [open, setOpen] = useState(false)
  const btn = useRef<HTMLButtonElement>(null)
  const menu = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    menu.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus()
    const onDoc = (e: PointerEvent) => {
      if (!menu.current?.contains(e.target as Node) && !btn.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', onDoc)
    return () => document.removeEventListener('pointerdown', onDoc)
  }, [open])
  const onKey = (e: KeyboardEvent) => {
    const items = [...(menu.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])]
    const k = items.indexOf(document.activeElement as HTMLElement)
    if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      setOpen(false)
      btn.current?.focus()
    } else if (e.key === 'Tab') setOpen(false)
    else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      items[(k + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus()
    }
  }
  const run = (fn: () => void) => {
    setOpen(false)
    fn()
    setTimeout(() => btn.current?.focus(), 0)
  }
  return (
    <span className="lfphmenu">
      <button ref={btn} type="button" className="lfphbtn" aria-label={`Photo ${i + 1} options`} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="5" cy="12" r="1.6" />
          <circle cx="12" cy="12" r="1.6" />
          <circle cx="19" cy="12" r="1.6" />
        </svg>
      </button>
      {open && (
        <div className="lpmenu lfphpop" role="menu" aria-label={`Photo ${i + 1} options`} ref={menu} onKeyDown={onKey}>
          {i > 0 && (
            <button type="button" role="menuitem" onClick={() => run(onCover)}>
              Make cover photo
            </button>
          )}
          {i > 0 && (
            <button type="button" role="menuitem" onClick={() => run(onEarlier)}>
              Move earlier
            </button>
          )}
          {i < n - 1 && (
            <button type="button" role="menuitem" onClick={() => run(onLater)}>
              Move later
            </button>
          )}
          {(i > 0 || i < n - 1) && <hr className="lpdiv" />}
          <button type="button" role="menuitem" className="danger" onClick={() => run(onRemove)}>
            Remove photo
          </button>
        </div>
      )}
    </span>
  )
}

const SLOTS: [DocSlot, string][] = [
  ['agreement', 'Listing agreement'],
  ['title', 'Title (TCT or CCT)'],
  ['taxdec', 'Tax declaration'],
  ['plan', 'Sketch plan'],
]

/** Step 6 documents (06b §9): the panel's slot list; files upload at once and attach on save. */
export function DocsField({ files, setFiles }: { files: FilesState; setFiles: Set }) {
  const toast = useToast()
  const ask = useConfirm()
  const input = useRef<HTMLInputElement>(null)
  const [slot, setSlot] = useState<DocSlot>('agreement')
  const docs = files.docs
  const raw = useRef(new Map<string, File>())

  /** One file up; a failed one keeps its row, its reason and "Try again" (issue #76). */
  const send = async (key: string, file: File): Promise<boolean> => {
    const r = await uploadFile('document', file)
    setFiles((s) => ({ ...s, docs: s.docs.map((d) => (d.key !== key ? d : r.ok ? { ...d, state: 'ok', uploadId: r.uploadId } : { ...d, state: 'fail', message: r.message })) }))
    if (r.ok) raw.current.delete(key)
    else toast(r.message)
    return r.ok
  }

  const add = async (list: File[]) => {
    const big = list.filter((f) => f.size > MAX_BYTES.document).map((f) => f.name)
    const take = list.filter((f) => f.size <= MAX_BYTES.document && f.size > 0)
    if (!take.length) {
      if (big.length) toast(addedText([], big))
      return
    }
    const rows = take.map((f) => ({ key: newKey('d'), id: null, uploadId: null, slot, fileName: f.name, uploadedOn: null, state: 'up' as const }))
    rows.forEach((d, i) => raw.current.set(d.key, take[i]))
    setFiles((s) => ({ ...s, docs: [...s.docs, ...rows] }))
    const ok: string[] = []
    for (let i = 0; i < take.length; i++) {
      if (await send(rows[i].key, take[i])) ok.push(take[i].name)
    }
    if (ok.length) toast(addedText(ok, big))
  }

  const pick = (s: DocSlot) => {
    setSlot(s)
    input.current?.click()
  }

  const slots = [...SLOTS, ...(docs.some((d) => d.slot === 'other') ? ([['other', 'Other']] as [DocSlot, string][]) : [])]
  return (
    <>
      <ul className="ldslots" id="lfDocs">
        {slots.map(([s, name]) => {
          const list = docs.filter((d) => d.slot === s)
          return (
            <li key={s} data-slot={s}>
              <span className={'ldst' + (list.some((d) => d.state === 'ok') ? ' done' : '')} aria-hidden="true">
                {list.some((d) => d.state === 'ok') ? '✓' : ''}
              </span>
              <div className="ldname">
                <span className="n">
                  {name}
                  {s === 'agreement' && !list.some((d) => d.state !== 'fail') && (
                    <span className="ldwarn" title="Attach the signed copy before marketing the listing">
                      Not attached yet
                    </span>
                  )}
                </span>
                {list.map((d) => (
                  <span key={d.key} className={'ldfile' + (d.state === 'fail' ? ' fail' : '')}>
                    <span className="ldopen" title={d.fileName}>
                      {d.fileName}
                    </span>
                    <span className="muted">{d.state === 'up' ? 'Uploading…' : d.uploadedOn ? fmtDate(d.uploadedOn) : ''}</span>
                    {d.state === 'fail' && (
                      <>
                        <span className="ferr" role="alert">
                          {d.message}
                        </span>
                        <button
                          type="button"
                          className="link"
                          aria-label={`Try again ${d.fileName}`}
                          onClick={() => {
                            const file = raw.current.get(d.key)
                            if (!file) return
                            setFiles((st) => ({ ...st, docs: st.docs.map((x) => (x.key === d.key ? { ...x, state: 'up' } : x)) }))
                            void send(d.key, file)
                          }}
                        >
                          Try again
                        </button>
                        <button type="button" className="ldx" aria-label={`Remove ${d.fileName}`} onClick={() => setFiles((st) => removeDoc(st, d.key))}>
                          &times;
                        </button>
                      </>
                    )}
                    {d.state === 'ok' && (
                      <button
                        type="button"
                        className="ldx"
                        aria-label={`Remove ${d.fileName}`}
                        onClick={() =>
                          ask('Remove this file?', `${d.fileName} is taken off this listing when you save.`, 'Remove file', () => {
                            setFiles((st) => removeDoc(st, d.key))
                            toast(`Removed ${d.fileName}`)
                          })
                        }
                      >
                        &times;
                      </button>
                    )}
                  </span>
                ))}
              </div>
              <button type="button" className="link ldup" aria-label={list.length ? `Add another file to ${name}` : `Upload ${name}`} onClick={() => pick(s)}>
                {list.length ? 'Add' : 'Upload'}
              </button>
            </li>
          )
        })}
      </ul>
      <button type="button" className="link ldanother" onClick={() => pick('other')}>
        + Add another document
      </button>
      <input
        ref={input}
        type="file"
        multiple
        hidden
        data-testid="formDocInput"
        onChange={(e) => {
          const list = [...(e.target.files ?? [])]
          e.target.value = ''
          void add(list)
        }}
      />
    </>
  )
}
