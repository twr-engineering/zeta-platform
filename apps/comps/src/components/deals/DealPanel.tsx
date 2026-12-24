'use client'

import 'leaflet/dist/leaflet.css'

import type * as Leaflet from 'leaflet'
import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState, type KeyboardEvent } from 'react'

import { useDeleteDeal } from '@/components/deal/useDeleteDeal'
import { Icon } from '@/components/Icon'
import { PhotoGallery } from '@/components/listings/PhotoGallery'
import { cssVar, TILE_ATTRIBUTION, TILE_URL, type L } from '@/components/map/zetaMap'
import { useToast } from '@/components/Toast'
import type { DealJSON } from '@/lib/data'
import type { PhotoJSON } from '@/lib/data-files'
import { askingChip, dealListing, dealTitle, factsLine, noPhotoCaption, panelSections, type DealListing, type Field } from '@/lib/details'
import { peso } from '@/lib/format'
import { linkLabel } from '@/lib/listing'
import { metres } from '@/lib/stats'
import { api, keepTrying, passing, useCompsDeals, useCompsPlaces, useData } from '@/lib/store'

/** Selected deal colours, the same in both themes (v2 07 §6). */
const SEL_FILL = '#FEDD00'
const SEL_STROKE = '#000000'
/** Other deals within about this distance show as grey dots (v2 06c §4). */
const NEAR_M = 450

/**
 * The closed deal side panel (v2 06c §4, 05 §6.12): opens from a row, a dot or `/deals?open={id}`.
 * Focus moves to its close button; Escape or × closes it and returns focus to the row. A deal
 * deleted by someone else while open closes it with "That deal is no longer saved."
 */
export function DealPanel() {
  const status = useData((s) => s.status)
  const selDeal = useData((s) => s.selDeal)
  const all = useData((s) => s.deals)
  const setSelDeal = useData((s) => s.setSelDeal)
  const toast = useToast()
  const d = selDeal === null ? null : (all.find((x) => x.id === selDeal) ?? null)
  const closeBtn = useRef<HTMLButtonElement>(null)

  // A deal that vanished (a sync, or another person's delete) closes the panel.
  const gone = status === 'ready' && selDeal !== null && !d
  useEffect(() => {
    if (!gone) return
    setSelDeal(null)
    toast('That deal is no longer saved.')
  }, [gone, setSelDeal, toast])

  // Focus moves to the close button each time another deal opens.
  useEffect(() => {
    if (selDeal !== null) closeBtn.current?.focus()
  }, [selDeal])

  const close = () => {
    const id = selDeal
    setSelDeal(null)
    if (id !== null) setTimeout(() => document.querySelector<HTMLElement>(`.drow[data-id="${id}"]`)?.focus(), 0)
  }
  const closeRef = useRef(close)
  useEffect(() => {
    closeRef.current = close
  })
  useEffect(() => {
    if (selDeal === null) return
    const onKey = (e: globalThis.KeyboardEvent) => {
      // A dialog (confirm) or an open menu handles its own Escape.
      if (e.key !== 'Escape' || e.defaultPrevented || document.querySelector('dialog[open]')) return
      closeRef.current()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [selDeal])

  const listings = useData((s) => s.listings)
  if (!d) return null
  const from = dealListing(d, listings)
  return (
    <aside className="lpanel dpanel" id="dealPanel" aria-labelledby="dpTitle" data-id={d.id}>
      <div className="lphead">
        <div className="lptitle">
          <h2 id="dpTitle">{dealTitle(d)}</h2>
          <div className="lpsub">
            <span className="pill sold">Sold</span>
            <span className="muted">{d.type.name}</span>
            {from && (from.live ? <ListingLink id={from.id} text={from.code ? `From listing ${from.code}` : 'From a Zeta listing'} /> : <span className="muted">{from.code ? `From listing ${from.code}` : 'From a Zeta listing'}</span>)}
          </div>
        </div>
        <button type="button" className="lpx" id="dpClose" ref={closeBtn} aria-label="Close the deal" onClick={close}>
          &times;
        </button>
      </div>
      <div className="lpbody">
        <PanelBody key={d.id} d={d} from={from} />
      </div>
      <PanelFoot d={d} />
    </aside>
  )
}

/** Opens the deal's listing in the app: its panel on Listings, All tab (CD-031). */
function ListingLink({ id, text }: { id: number; text: string }) {
  const router = useRouter()
  return (
    <button type="button" className="link" onClick={() => router.push(`/listings?open=${id}`)}>
      {text}
    </button>
  )
}

function PanelBody({ d, from }: { d: DealJSON; from: DealListing | null }) {
  // The listing's photos, when it has any (v2 06c §4); the mini map with its caption otherwise.
  const photosOf = from?.live && from.photos > 0 ? from.id : null
  const [photos, setPhotos] = useState<PhotoJSON[] | null>(null)
  const [failed, setFailed] = useState(false)
  const photosFrom = useData((s) => s.photosFrom)
  useEffect(() => {
    if (photosOf === null) return
    let dead = false
    const stop = keepTrying(async () => {
      const res = await api<{ photos: PhotoJSON[] }>(`/api/listings/${photosOf}`, 'GET')
      if (dead) return true
      if (res.ok) setPhotos(res.data.photos)
      else setFailed(true)
      return !passing(res)
    })
    return () => {
      dead = true
      stop()
    }
  }, [photosOf, photosFrom])
  // Photos already shown stay when only their new links could not be had.
  const gallery = photosOf !== null && (photos ? photos.length > 0 : !failed)
  const people = useData((s) => s.people)
  const user = useData((s) => s.user)
  const addedBy = d.createdBy === null ? null : (people.find((p) => p.id === d.createdBy)?.name ?? (user && user.id === d.createdBy ? user.name : null))
  const chip = d.asking ? askingChip(d.asking, d.price) : null
  const hasPin = Number.isFinite(d.lat) && Number.isFinite(d.lng)
  const sections = panelSections(d, addedBy, from)
  const source = sections.find((s) => s.title === 'Source')
  return (
    <>
      <div className="dpgallery">
        {gallery ? (
          <PhotoGallery photos={photos} />
        ) : hasPin ? (
          <MiniMap d={d} caption={noPhotoCaption(from)} />
        ) : (
          <div className="dpnomap">No photos and no map pin for this deal.</div>
        )}
      </div>
      <div className="dpprice">
        <div className="pr">
          <span className="num">{peso(d.price)}</span>
          <small>{peso(d.pp)} / sqm</small>
        </div>
        <p className="facts">{factsLine(d)}</p>
        {chip && <span className={`vs ask ${chip.kind}`}>{chip.text}</span>}
      </div>
      {sections
        .filter((s) => s.title !== 'Source')
        .map((s) => (
          <Section key={s.title} title={s.title} fields={s.fields} />
        ))}
      {d.note && (
        <section className="dpsec" aria-labelledby="dps-Notes">
          <h3 id="dps-Notes">Notes</h3>
          <p className="dpnote">{d.note}</p>
        </section>
      )}
      {source && <Section title="Source" fields={source.fields} />}
    </>
  )
}

function Section({ title, fields }: { title: string; fields: Field[] }) {
  return (
    <section className="dpsec" aria-labelledby={`dps-${title}`}>
      <h3 id={`dps-${title}`}>{title}</h3>
      <dl className="kv dpkv">
        {fields.map((f) => (
          <div key={f.label}>
            <dt>{f.label}</dt>
            <dd>
              <FieldValue f={f} />
            </dd>
          </div>
        ))}
      </dl>
    </section>
  )
}

function FieldValue({ f }: { f: Field }) {
  if (f.kind === 'text') return <>{f.value}</>
  if (f.kind === 'listing') return <ListingLink id={f.id} text={f.value} />
  // The last word and the icon stay together, so the icon never sits alone on a new line.
  const words = linkLabel(f.href).split(' ')
  const last = words.pop()
  return (
    <a className="link extlink" href={f.href} target="_blank" rel="noopener noreferrer">
      {words.length ? words.join(' ') + ' ' : ''}
      <span className="nw">
        {last}
        <Icon name="external" className="ext" />
      </span>
      <span className="srl"> (opens in a new tab)</span>
    </a>
  )
}

/** The foot: "Edit deal" and "⋯" with "Delete deal" (v2 05 §6.11 menu keys). */
function PanelFoot({ d }: { d: DealJSON }) {
  const router = useRouter()
  const deleteDeal = useDeleteDeal()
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

  return (
    <div className="lpfoot dpfoot">
      <button type="button" className="btn" id="dpEdit" onClick={() => router.push(`/deals/${d.id}/edit`)}>
        <Icon name="edit" />
        Edit deal
      </button>
      <div className="lpmore">
        <button
          type="button"
          className="kebab"
          id="dpMore"
          ref={btn}
          aria-label="More actions"
          aria-haspopup="menu"
          aria-expanded={open}
          aria-controls="dpMenu"
          onClick={() => setOpen(!open)}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <circle cx="5" cy="12" r="1.8" />
            <circle cx="12" cy="12" r="1.8" />
            <circle cx="19" cy="12" r="1.8" />
          </svg>
        </button>
        {open && (
          <div className="lpmenu" id="dpMenu" role="menu" aria-label="More actions" ref={menu} onKeyDown={onMenuKey}>
            <button
              type="button"
              role="menuitem"
              className="danger"
              id="dpDelete"
              onClick={() => {
                setOpen(false)
                deleteDeal(d)
              }}
            >
              Delete deal
            </button>
          </div>
        )}
      </div>
    </div>
  )
}

/**
 * The panel mini map (v2 07 §6): not draggable, not zoomable, no keyboard; centred on the deal at
 * the zoom where 450 m fits half its height; the deal as a yellow dot with a black ring, other
 * deals nearby as grey dots, place names under their centres, a scale bar and the caption chip.
 */
function MiniMap({ d, caption }: { d: DealJSON; caption: string }) {
  const box = useRef<HTMLDivElement>(null)
  const deals = useCompsDeals()
  const places = useCompsPlaces()
  const { id, lat, lng } = d
  const live = useRef({ deals, places })
  useEffect(() => {
    live.current = { deals, places }
  })

  useEffect(() => {
    let dead = false
    let map: Leaflet.Map | null = null
    void import('leaflet').then((mod) => {
      if (dead || !box.current) return
      const Lf = (mod.default ?? mod) as L
      const el = box.current
      map = Lf.map(el, {
        dragging: false,
        scrollWheelZoom: false,
        touchZoom: false,
        doubleClickZoom: false,
        boxZoom: false,
        keyboard: false,
        zoomControl: false,
        attributionControl: true,
        zoomSnap: 0,
      })
      Lf.tileLayer(TILE_URL, { maxZoom: 19, attribution: TILE_ATTRIBUTION }).addTo(map)
      Lf.control.scale({ metric: true, imperial: false, position: 'bottomleft' }).addTo(map)
      const h = el.clientHeight || 300
      const zoom = Math.log2((156543.03392 * Math.cos((lat * Math.PI) / 180) * h) / (2 * NEAR_M))
      map.setView([lat, lng], Math.min(18, zoom))
      const renderer = Lf.canvas({ padding: 0.2 })
      const muted = cssVar('--muted')
      const { deals: ds, places: ps } = live.current
      for (const o of ds) {
        if (o.id === id || metres({ lat, lng }, o) > NEAR_M * 1.6) continue
        Lf.circleMarker([o.lat, o.lng], { renderer, radius: 4.5, color: muted, weight: 0, fillColor: muted, fillOpacity: 0.55, interactive: false }).addTo(map)
      }
      for (const p of ps) {
        if (metres({ lat, lng }, p) > NEAR_M * 2) continue
        Lf.marker([p.lat, p.lng], {
          interactive: false,
          keyboard: false,
          icon: Lf.divIcon({ className: 'mmlab', html: `<span>${escapeHtml(p.name)}</span>`, iconSize: [0, 0], iconAnchor: [0, -26] }),
        }).addTo(map)
      }
      Lf.circleMarker([lat, lng], { renderer, radius: 11, color: SEL_STROKE, weight: 2.5, fillColor: SEL_FILL, fillOpacity: 1, interactive: false }).addTo(map)
    })
    return () => {
      dead = true
      map?.remove()
    }
  }, [id, lat, lng])

  return (
    <div className="dpmap">
      <div ref={box} className="zmap minimap" role="figure" aria-label="Map of where this deal is, with other sales nearby" />
      <span className="dpcap">{caption}</span>
    </div>
  )
}

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)
