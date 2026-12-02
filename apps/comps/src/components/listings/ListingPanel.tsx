'use client'

import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState, type KeyboardEvent } from 'react'

import { useConfirm } from '@/components/Confirm'
import { Icon, type IconName } from '@/components/Icon'
import { useToast } from '@/components/Toast'
import type { HistoryJSON, ListingJSON } from '@/lib/data-listings'
import type { DocumentJSON, PhotoJSON } from '@/lib/data-files'
import { listingUrl } from '@/lib/listing'
import { pcChip, priceCheck } from '@/lib/listings'
import { lFacts, lName, mediaLink, panelPrice, statusPill, type LRow } from '@/lib/listings/view'
import { api, useCompsDeals, useData } from '@/lib/store'

import { CloseDialog, TakeOffDialog } from './ListingDialogs'
import { AgreementTab, HistoryTab, OverviewTab, PriceCheckTab } from './PanelTabs'
import { SAVE_FAILED, DELETED_ELSEWHERE, useDeleteListing, useListingAction } from './useListingActions'
import { useListingRows } from './useListingRows'

export type Detail = { id: number; version: number; history: HistoryJSON[]; photos: PhotoJSON[]; documents: DocumentJSON[] }

type PTab = 'overview' | 'price' | 'agreement' | 'history'
const PTABS: [PTab, string][] = [
  ['overview', 'Overview'],
  ['price', 'Price check'],
  ['agreement', 'Agreement'],
  ['history', 'History'],
]

/** Opens on mount, from the foot or a Comps link. */
export type Dlg = { kind: 'close' | 'addPrice' | 'off' } | null

/**
 * The listing side panel (06a §7, 05 §6.12). Opens from a card or `/listings?open={id}`; the
 * summary from the bootstrap shows at once, History, photos and documents come from
 * `GET /api/listings/{id}` (skeletons until then) and again after every change of version.
 */
export function ListingPanel() {
  const status = useData((s) => s.status)
  const sel = useData((s) => s.selListing)
  const setSel = useData((s) => s.setSelListing)
  const rows = useListingRows()
  const toast = useToast()
  const r = sel === null ? null : (rows.find((x) => x.l.id === sel) ?? null)
  const closeBtn = useRef<HTMLButtonElement>(null)
  const [detail, setDetail] = useState<Detail | null>(null)
  const [tab, setTab] = useState<PTab>('overview')
  const [photo, setPhoto] = useState(0)
  const [shownId, setShownId] = useState<number | null>(null)
  const [dlg, setDlg] = useState<Dlg>(null)

  // Another listing starts on Overview and photo 1; the same one keeps its tab and photo.
  if (sel !== shownId) {
    setShownId(sel)
    setTab('overview')
    setPhoto(0)
    setDlg(null)
  }

  const gone = status === 'ready' && sel !== null && !r
  useEffect(() => {
    if (!gone) return
    setSel(null)
    toast(DELETED_ELSEWHERE)
  }, [gone, setSel, toast])

  useEffect(() => {
    if (sel !== null) closeBtn.current?.focus()
  }, [sel])

  const version = r?.l.version
  useEffect(() => {
    if (sel === null || version === undefined) return
    let dead = false
    void api<{ listing: ListingJSON; history: HistoryJSON[]; photos: PhotoJSON[]; documents: DocumentJSON[] }>(`/api/listings/${sel}`, 'GET').then((res) => {
      if (dead || !res.ok) return
      setDetail({ id: sel, version: res.data.listing.version, history: res.data.history, photos: res.data.photos, documents: res.data.documents })
    })
    return () => {
      dead = true
    }
  }, [sel, version])

  const close = () => {
    const id = sel
    setSel(null)
    if (id !== null) setTimeout(() => document.querySelector<HTMLElement>(`.lcard[data-id="${id}"]`)?.focus(), 0)
  }
  const closeRef = useRef(close)
  useEffect(() => {
    closeRef.current = close
  })
  useEffect(() => {
    if (sel === null) return
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || document.querySelector('dialog[open]')) return
      closeRef.current()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [sel])

  // The card stays selected and in view.
  useEffect(() => {
    if (sel !== null) document.querySelector(`.lcard[data-id="${sel}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [sel])

  if (!r) return null
  const l = r.l
  const d = detail && detail.id === l.id ? detail : null
  const pill = statusPill(l)
  return (
    <aside className="lpanel" id="listingPanel" aria-labelledby="lpTitle" data-id={l.id}>
      <div className="lphead">
        <div className="lptitle">
          <h2 id="lpTitle">
            {l.code || 'Listing'} · {r.place?.name ?? ''}
          </h2>
          <div className="lpsub">
            <span className={`pill ${pill.cls}`}>{pill.text}</span>
            {l.mode === 'Rent' && <span className="pill forrent">For rent</span>}
            {(l.status === 'Active' || l.status === 'Reserved') && l.code && <CopyLink code={l.code} />}
          </div>
        </div>
        <button type="button" className="lpx" id="lpClose" ref={closeBtn} aria-label="Close the listing" onClick={close}>
          &times;
        </button>
      </div>
      <div className="lpbody">
        <Gallery r={r} photos={d?.photos ?? null} at={photo} onAt={setPhoto} />
        <Media l={l} />
        <PriceBlock r={r} />
        <Attention r={r} />
        <div className="lptabs" role="tablist" aria-label="Listing details" onKeyDown={(e) => tabKeys(e, tab, setTab)}>
          {PTABS.map(([k, label]) => (
            <button
              key={k}
              type="button"
              role="tab"
              id={`lpt-${k}`}
              aria-selected={tab === k}
              aria-controls={`lpp-${k}`}
              tabIndex={tab === k ? 0 : -1}
              className={tab === k ? 'on' : undefined}
              onClick={() => setTab(k)}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="lptab" role="tabpanel" id={`lpp-${tab}`} aria-labelledby={`lpt-${tab}`}>
          {tab === 'overview' && <OverviewTab r={r} onAddPrice={() => setDlg({ kind: 'addPrice' })} />}
          {tab === 'price' && <PriceCheckTab r={r} />}
          {tab === 'agreement' && <AgreementTab r={r} documents={d?.documents ?? null} onDetail={(x) => setDetail({ id: l.id, version: x.listing.version, history: x.history, photos: d?.photos ?? [], documents: x.documents })} />}
          {tab === 'history' && <HistoryTab l={l} history={d?.history ?? null} />}
        </div>
      </div>
      <Foot r={r} onDialog={setDlg} />
      {dlg?.kind === 'close' && <CloseDialog r={r} addPrice={false} onClose={() => { setDlg(null); focusMain() }} />}
      {dlg?.kind === 'addPrice' && <CloseDialog r={r} addPrice onClose={() => { setDlg(null); focusMain() }} />}
      {dlg?.kind === 'off' && <TakeOffDialog r={r} onClose={() => { setDlg(null); setTimeout(() => document.getElementById('lpMore')?.focus(), 0) }} />}
    </aside>
  )
}

const focusMain = () => setTimeout(() => document.getElementById('lpMain')?.focus(), 0)

function tabKeys(e: KeyboardEvent, tab: PTab, setTab: (t: PTab) => void) {
  if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
  e.preventDefault()
  const i = PTABS.findIndex(([k]) => k === tab)
  const next = PTABS[(i + (e.key === 'ArrowRight' ? 1 : -1) + PTABS.length) % PTABS.length][0]
  setTab(next)
  document.getElementById(`lpt-${next}`)?.focus()
}

/** Copy link (06a §7.1, 05 §6.15): the public link, "Copied" for 2.5 s and a toast. */
function CopyLink({ code }: { code: string }) {
  const toast = useToast()
  const [done, setDone] = useState(false)
  useEffect(() => {
    if (!done) return
    const t = setTimeout(() => setDone(false), 2500)
    return () => clearTimeout(t)
  }, [done])
  const copy = async () => {
    const url = listingUrl(code)
    let ok = false
    try {
      await navigator.clipboard.writeText(url)
      ok = true
    } catch {
      // The older copy command, for browsers that block the clipboard.
      const ta = document.createElement('textarea')
      ta.value = url
      ta.setAttribute('readonly', '')
      ta.style.position = 'fixed'
      ta.style.opacity = '0'
      document.body.appendChild(ta)
      ta.select()
      try {
        ok = document.execCommand('copy')
      } catch {
        ok = false
      }
      ta.remove()
    }
    if (!ok) return toast(`Copy this link: ${url}`)
    setDone(true)
    toast(`Link copied: ${url}`)
  }
  return (
    <button type="button" className={'copylink' + (done ? ' done' : '')} id="lpCopy" title="Copy the public link to this listing" onClick={() => void copy()}>
      <Icon name={done ? 'tick' : 'link'} />
      {done ? 'Copied' : 'Copy link'}
    </button>
  )
}

function Gallery({ r, photos, at, onAt }: { r: LRow; photos: PhotoJSON[] | null; at: number; onAt: (i: number) => void }) {
  if (photos === null && r.l.photoCount > 0) return <div className="lpgallery"><div className="skel lpmainph" /></div>
  if (!photos?.length) return <div className="lpgallery"><div className="lpnophoto">No photos yet. Add them from Edit.</div></div>
  const i = Math.min(at, photos.length - 1)
  return (
    <div className="lpgallery">
      <div className="lpmainph">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={photos[i].urls[1200]} alt={`Photo ${i + 1} of ${photos.length}`} />
        <span className="lpcount">
          <Icon name="camera" />
          {i + 1} of {photos.length}
        </span>
      </div>
      <div className="lpthumbs">
        {photos.map((p, k) => (
          <button key={p.id} type="button" className={k === i ? 'on' : undefined} aria-label={`Photo ${k + 1}`} aria-pressed={k === i} onClick={() => onAt(k)}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={p.urls[400]} alt="" loading="lazy" />
          </button>
        ))}
      </div>
    </div>
  )
}

function Media({ l }: { l: ListingJSON }) {
  const video = mediaLink(l.videoUrl, 'video')
  const tour = mediaLink(l.tourUrl, 'tour')
  if (!video && !tour) return null
  return (
    <div className="lpmedia">
      {video && (
        <a className="btn" href={video.href} target="_blank" rel="noopener noreferrer">
          <Icon name="play" />
          {video.text}
          <span className="srl"> (opens in a new tab)</span>
        </a>
      )}
      {tour && (
        <a className="btn" href={tour.href} target="_blank" rel="noopener noreferrer">
          <Icon name="tour" />
          {tour.text}
          <span className="srl"> (opens in a new tab)</span>
        </a>
      )}
    </div>
  )
}

function PriceBlock({ r }: { r: LRow }) {
  const deals = useCompsDeals()
  const today = useData((s) => s.today)
  const l = r.l
  const p = panelPrice(l)
  const chip = pcChip(priceCheck({ ...l, status: l.status === 'Closed' ? 'Active' : l.status }, deals, { compsCity: !!r.city?.usedForComps, today }))
  const facts = lFacts(r)
  return (
    <div className="dpprice lpprice">
      <div className="pr">
        <span className={p.empty ? 'num none' : 'num'}>{p.main}</span>
        {p.small && <small>{p.small}</small>}
      </div>
      {l.priceHidden && l.price && (
        <p className="lphidden">
          <Icon name="eyeOff" />
          <span>
            The website shows <strong>Price upon request</strong>. Only the team sees this price.
          </span>
        </p>
      )}
      {l.title && <p className="lptitle2">{l.title}</p>}
      {facts && <p className="facts">{facts}</p>}
      {chip && <span className={`pcchip ${chip.startsWith('▲') ? 'up' : chip.startsWith('▼') ? 'down' : ''}`}>{chip}</span>}
    </div>
  )
}

const ATTN_ICON: Record<string, IconName> = { calendar: 'calendar', camera: 'camera', tag: 'tag', pin: 'pin', document: 'document', ruler: 'ruler', clock: 'clock', copy: 'copy' }

function Attention({ r }: { r: LRow }) {
  const router = useRouter()
  if (!r.attention.length) return null
  return (
    <div className="lpattn" role="note" aria-label="Needs attention">
      {r.attention.map((a) => {
        const body = (
          <>
            <Icon name={ATTN_ICON[a.icon] ?? 'info'} />
            <span className="t">{a.text}</span>
          </>
        )
        if (!a.fix) return <div key={a.key} className="item">{body}</div>
        const href = 'review' in a.fix ? `/listings/${r.l.id}/edit?step=review` : `/listings/${r.l.id}/edit?focus=${a.fix.field}`
        return (
          <button key={a.key} type="button" className="item fix" onClick={() => router.push(href)}>
            {body}
            <span className="fixlink">Fix</span>
          </button>
        )
      })}
    </div>
  )
}

/** The foot (06a §7.4): Edit, the main next step, and "⋯" with the rest; Delete last, in red. */
function Foot({ r, onDialog }: { r: LRow; onDialog: (d: Dlg) => void }) {
  const router = useRouter()
  const ask = useConfirm()
  const send = useListingAction()
  const del = useDeleteListing()
  const toast = useToast()
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const btn = useRef<HTMLButtonElement>(null)
  const menu = useRef<HTMLDivElement>(null)
  const l = r.l
  const code = lName(l)
  const sale = l.mode === 'Sale'

  useEffect(() => {
    if (!open) return
    menu.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus()
    const onDoc = (e: PointerEvent) => {
      if (!menu.current?.contains(e.target as Node) && !btn.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', onDoc)
    return () => document.removeEventListener('pointerdown', onDoc)
  }, [open])

  const onMenuKey = (e: KeyboardEvent) => {
    const items = [...(menu.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])]
    const i = items.indexOf(document.activeElement as HTMLElement)
    if (e.key === 'Escape') {
      e.preventDefault()
      setOpen(false)
      btn.current?.focus()
    } else if (e.key === 'Tab') setOpen(false)
    else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      items[(i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus()
    }
  }

  const quick = async (action: string, done: string) => {
    if (busy) return
    setBusy(true)
    await send(l, action, {}, () => done)
    setBusy(false)
  }
  const putBack = () => void quick('activate', `${code} is active`)
  const reopen = () =>
    ask(`Reopen ${code}?`, l.liveDealId ? 'It goes back to active, and its closed deal is removed from the comps.' : 'It goes back to active.', 'Reopen', () => void quick('reopen', `${code} reopened`))

  type Item = { id: string; text: string; run: () => void; danger?: true }
  let main: { text: string; run: () => void; outline?: true }
  let items: Item[] = []
  switch (l.status) {
    case 'Draft':
      main = { text: 'Publish', run: () => router.push(`/listings/${l.id}/edit?step=review&publish=1`) }
      break
    case 'Active':
      main = { text: sale ? 'Mark sold' : 'Mark leased', run: () => onDialog({ kind: 'close' }) }
      items = [
        { id: 'lpReserve', text: 'Mark reserved', run: () => void quick('reserve', `${code} marked reserved`) },
        { id: 'lpOff', text: 'Take off market', run: () => onDialog({ kind: 'off' }) },
      ]
      break
    case 'Reserved':
      main = { text: sale ? 'Mark sold' : 'Mark leased', run: () => onDialog({ kind: 'close' }) }
      items = [
        { id: 'lpActivate', text: 'Back to active', run: () => void quick('activate', `${code} is active`) },
        { id: 'lpOff', text: 'Take off market', run: () => onDialog({ kind: 'off' }) },
      ]
      break
    case 'Off':
      main = { text: 'Put back on market', run: putBack }
      break
    default:
      main = { text: 'Reopen', run: reopen, outline: true }
  }
  items.push({ id: 'lpDelete', text: 'Delete listing', run: () => del(l, r.place?.name ?? ''), danger: true })

  return (
    <div className="lpfoot lfoot3">
      <button type="button" className="btn" id="lpEdit" onClick={() => router.push(`/listings/${l.id}/edit`)}>
        <Icon name="edit" />
        Edit
      </button>
      <button
        type="button"
        className={'btn' + (main.outline ? '' : ' primary')}
        id="lpMain"
        disabled={busy}
        onClick={() => {
          if (typeof navigator !== 'undefined' && !navigator.onLine) return toast(SAVE_FAILED)
          main.run()
        }}
      >
        {main.text}
      </button>
      <div className="lpmore">
        <button type="button" className="kebab" id="lpMore" ref={btn} aria-label="More actions" aria-haspopup="menu" aria-expanded={open} aria-controls="lpMenu" onClick={() => setOpen(!open)}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <circle cx="5" cy="12" r="1.6" />
            <circle cx="12" cy="12" r="1.6" />
            <circle cx="19" cy="12" r="1.6" />
          </svg>
        </button>
        {open && (
          <div className="lpmenu" id="lpMenu" role="menu" aria-label="More actions" ref={menu} onKeyDown={onMenuKey}>
            {items.map((it) => (
              <div key={it.id} role="none">
                {it.danger && items.length > 1 && <hr className="lpdiv" />}
                <button
                  type="button"
                  role="menuitem"
                  id={it.id}
                  className={it.danger ? 'danger' : undefined}
                  disabled={busy}
                  onClick={() => {
                    setOpen(false)
                    it.run()
                  }}
                >
                  {it.text}
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
