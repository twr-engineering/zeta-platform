'use client'

import 'leaflet/dist/leaflet.css'

import type * as Leaflet from 'leaflet'
import { useEffect, useMemo, useRef, useState } from 'react'

import { Icon } from '@/components/Icon'
import { controlBoxes } from '@/components/map/controls'
import { FullScreenButton, LayerTile, MapHint } from '@/components/map/MapControls'
import { createZetaMap, cssVar, ZOOM_STEP, type L, type ZetaMap } from '@/components/map/zetaMap'
import { lPriceText, priceTag, statusWord } from '@/lib/listings'
import { lFacts, type LRow } from '@/lib/listings/view'
import { bubbleWidth, groupPins, mapCity, pillWidth, placeBubbles, placeLabels, shortCity, type Box } from '@/lib/map/pins'
import { useData } from '@/lib/store'

import { useShownListings } from './useListingRows'

const LABEL = 'Map of listings. Drag or use the arrow keys to move it. Scroll, pinch, or use the plus and minus buttons to zoom.'
const CDO = 'Cagayan de Oro City'

type St = {
  L: L
  map: Leaflet.Map
  zm: ZetaMap
  layer: Leaflet.LayerGroup
  labels: HTMLDivElement
  /** The map point under the top left corner when the names were last placed. */
  labelsAt: Leaflet.LatLng | null
  /** Set while the app moves the map, so only a person's move counts as "moved". */
  auto: boolean
  /** The lowest zoom of the city view (one level out from the fit of the whole city). */
  cityMin: number
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)
const pinned = (r: LRow) => r.l.status !== 'Draft' && r.l.lat !== null && r.l.lng !== null
const pinCls = (r: LRow) => ({ Active: 'pa', Reserved: 'pr', Off: 'po', Closed: 'pc', Draft: 'pa' })[r.l.status]

/**
 * The Listings map (v2 PRD 07 §3): one city at a time, price pills that merge into numbered
 * circles when they would overlap, the selected listing as a yellow pill on top, place labels, the
 * pop-up card, the all-cities view with city bubbles, the buttons and the legend notes.
 */
export function ListingsMap({ full, onFull, alone }: { full: boolean; onFull: () => void; alone: boolean }) {
  const { all } = useShownListings()
  const lst = useData((s) => s.lst)
  const sel = useData((s) => s.selListing)
  const hov = useData((s) => s.hovListing)
  const cities = useData((s) => s.cities)
  const locations = useData((s) => s.locations)
  const setLst = useData((s) => s.setLst)

  const box = useRef<HTMLDivElement>(null)
  const st = useRef<St | null>(null)
  const [lmap, setLmap] = useState<Leaflet.Map | null>(null)
  const [moved, setMoved] = useState(false)
  const [allView, setAllView] = useState(false)
  const [pop, setPop] = useState<number | null>(null)
  const [groups, setGroups] = useState(0)
  const [, setTick] = useState(0)
  const [height, setHeight] = useState(560)

  const pins = useMemo(() => all.filter(pinned), [all])
  const byCity = useMemo(() => {
    const m = new Map<number, { id: number; name: string; rows: LRow[] }>()
    for (const r of pins) {
      if (!r.city) continue
      const c = m.get(r.city.id) ?? { id: r.city.id, name: r.city.name, rows: [] }
      c.rows.push(r)
      m.set(r.city.id, c)
    }
    return m
  }, [pins])
  const selRow = sel === null ? null : (all.find((r) => r.l.id === sel) ?? null)
  const fallback = cities.find((c) => c.name === CDO)?.id ?? cities[0]?.id ?? null
  const cityId = mapCity({
    selected: selRow && pinned(selRow) ? (selRow.city?.id ?? null) : null,
    remembered: lst.mapCity,
    counts: [...byCity.values()].map((c) => ({ id: c.id, name: c.name, n: c.rows.length })),
    fallback,
  })
  const city = cities.find((c) => c.id === cityId) ?? null
  const cityRows = cityId === null ? [] : (byCity.get(cityId)?.rows ?? [])
  const cityPlaces = locations.filter((p) => p.cityId === cityId)
  const many = byCity.size > 1
  const noPin = all.filter((r) => r.l.status !== 'Draft' && (r.l.lat === null || r.l.lng === null)).length
  const elsewhere = allView ? 0 : pins.filter((r) => r.city?.id !== cityId).length

  const live = useRef({ pins, cityRows, cityPlaces, byCity, sel, allView, group: lst.mapGroup, cityName: city?.name ?? '', cityId })
  useEffect(() => {
    live.current = { pins, cityRows, cityPlaces, byCity, sel, allView: live.current.allView, group: lst.mapGroup, cityName: city?.name ?? '', cityId }
  })


  // Leaflet's handlers are set once; they call the latest functions through these.
  const fns = useRef({ draw: () => {}, openCity: (_: number | null) => {}, nearestCity: (_: Leaflet.LatLng): number | null => null })
  const allZoom = useRef(0)
  const wrap = useRef<HTMLDivElement>(null)
  const opened = useRef(false)

  // ----- height (07 §3.1) -----
  useEffect(() => {
    const fit = () => {
      const narrow = window.innerWidth <= 760
      setHeight(Math.max(360, Math.min(window.innerHeight - (narrow ? 190 : 170), alone ? 1000 : 860)))
    }
    fit()
    window.addEventListener('resize', fit)
    return () => window.removeEventListener('resize', fit)
  }, [alone])

  // ----- create once -----
  useEffect(() => {
    let dead = false
    let destroy: (() => void) | null = null
    void import('leaflet').then((mod) => {
      if (dead || !box.current) return
      const Lf = (mod.default ?? mod) as L
      const zm = createZetaMap(Lf, box.current, LABEL)
      destroy = zm.destroy
      const map = zm.map
      map.setView([8.477, 124.647], 13)
      const layer = Lf.layerGroup().addTo(map)
      const labels = document.createElement('div')
      labels.className = 'maplabels'
      map.getContainer().appendChild(labels)
      st.current = { L: Lf, map, zm, layer, labels, labelsAt: null, auto: false, cityMin: 0 }
      map.on('movestart zoomstart', () => {
        if (st.current && !st.current.auto && !live.current.allView) setMoved(true)
      })
      map.on('dragstart zoomstart', () => setPop(null))
      map.on('moveend zoomend resize', () => {
        fns.current.draw()
        setTick((t) => t + 1)
      })
      map.on('move', () => {
        // The names sit over the map in screen pixels: carry them along until the drag ends and they are placed again.
        const s = st.current
        if (s?.labelsAt) {
          const d = map.latLngToContainerPoint(s.labelsAt)
          s.labels.style.transform = `translate(${d.x}px, ${d.y}px)`
        }
        setTick((t) => t + 1)
      })
      // Zooming in on the all-cities view (wheel, pinch, keys) opens the city nearest the middle.
      map.on('zoomend', () => {
        const s = st.current
        if (!s || s.auto || !live.current.allView) return
        if (map.getZoom() > allZoom.current + 0.2) fns.current.openCity(fns.current.nearestCity(map.getCenter()))
      })
      setLmap(map)
    })
    return () => {
      dead = true
      destroy?.()
      st.current = null
    }
  }, [])

  // ----- views -----
  const fitCity = () => {
    const s = st.current
    if (!s) return
    const { cityRows: rows, cityPlaces: places, group, pins: ps } = live.current
    const grp = group ? ps.filter((r) => group.includes(r.l.id)) : []
    const pts: [number, number][] = (grp.length ? grp : rows).map((r) => [r.l.lat!, r.l.lng!])
    const wide: [number, number][] = rows.length ? rows.map((r) => [r.l.lat!, r.l.lng!]) : places.map((p) => [p.lat, p.lng])
    const use = pts.length ? pts : wide
    if (!use.length) return
    s.auto = true
    s.map.setMinZoom(0)
    s.map.setMaxZoom(19)
    const pad = s.L.point(60, 60)
    s.cityMin = Math.max(0, Math.min(17, s.map.getBoundsZoom(s.L.latLngBounds(wide.length ? wide : use), false, pad)) - 1)
    s.map.fitBounds(s.L.latLngBounds(use), { padding: [60, 60], maxZoom: 17, animate: false })
    s.map.setMinZoom(Math.min(s.cityMin, s.map.getZoom()))
    s.auto = false
    draw()
  }

  const enterAll = () => {
    const s = st.current
    if (!s) return
    const pts = [...live.current.byCity.values()].map((c) => avg(c.rows))
    if (!pts.length) return
    s.auto = true
    s.map.setMinZoom(0)
    const mapH = s.map.getSize().y
    const top = s.map.getContainer().getBoundingClientRect().top
    const visible = full ? mapH : Math.min(mapH, Math.max(320, window.innerHeight - top - 40), 560)
    const extra = Math.max(0, mapH - visible)
    s.map.fitBounds(s.L.latLngBounds(pts), { paddingTopLeft: [90, 90], paddingBottomRight: [90, 90 + extra], maxZoom: 15, animate: false })
    allZoom.current = s.map.getZoom()
    s.auto = false
    live.current.allView = true
    setAllView(true)
    setMoved(false)
    setPop(null)
    draw()
  }

  const openCity = (id: number | null) => {
    if (id === null) return
    live.current.allView = false
    setAllView(false)
    // The city opens with "Show the whole city" ready, and focus goes there (07 §3.5).
    opened.current = true
    setMoved(true)
    setLst({ mapCity: id, mapGroup: null })
    // The same city: nothing in the list changes, so fit it here.
    if (id === live.current.cityId) fitCity()
    setTimeout(() => document.getElementById('mapWhole')?.focus(), 0)
  }

  const nearestCity = (c: Leaflet.LatLng): number | null => {
    let best: number | null = null
    let d = Infinity
    for (const x of live.current.byCity.values()) {
      const [la, ln] = avg(x.rows)
      const dd = (la - c.lat) ** 2 + (ln - c.lng) ** 2
      if (dd < d) {
        d = dd
        best = x.id
      }
    }
    return best
  }

  /** After the list, city or group changes: back to the city view and fit it. */
  const refit = () => {
    if (live.current.allView && !live.current.group && useData.getState().lst.mapCity === null) return draw()
    live.current.allView = false
    setAllView(false)
    setPop(null)
    if (!live.current.group && !opened.current) setMoved(false)
    opened.current = false
    fitCity()
  }

  // ----- drawing -----
  const draw = () => {
    const s = st.current
    if (!s) return
    const { L: Lf, map, layer, labels } = s
    layer.clearLayers()
    labels.textContent = ''
    labels.style.transform = ''
    s.labelsAt = map.containerPointToLatLng([0, 0])
    const size = map.getSize()
    const north = map.getContainer().querySelector('.mapnorth')
    const cur = live.current
    if (cur.allView) {
      if (north) north.textContent = 'All cities · N ↑'
      const items = [...cur.byCity.values()].map((c) => {
        const [la, ln] = avg(c.rows)
        const p = map.latLngToContainerPoint([la, ln])
        return { x: p.x, y: p.y, w: bubbleWidth(shortCity(c.name), c.rows.length), n: c.rows.length, item: c }
      })
      for (const b of placeBubbles(items)) {
        const at = map.containerPointToLatLng([b.x + b.w / 2, b.y + 15])
        if (b.moved) {
          const real = map.containerPointToLatLng([b.at.x, b.at.y])
          Lf.polyline([real, at], { color: cssVar('--muted'), weight: 1, interactive: false }).addTo(layer)
          Lf.circleMarker(real, { radius: 4, weight: 0, fillColor: cssVar('--ink'), fillOpacity: 1, interactive: false }).addTo(layer)
        }
        const n = b.item.rows.length
        const m = Lf.marker(at, {
          keyboard: true,
          icon: Lf.divIcon({
            className: 'lbubble',
            html: `<span>${esc(shortCity(b.item.name))}</span><b>${n}</b>`,
            iconSize: [b.w, 30],
            iconAnchor: [b.w / 2, 15],
          }),
        })
        m.on('click', () => openCity(b.item.id))
        m.addTo(layer)
        aria(m, `${b.item.name}, ${n} listing${n === 1 ? '' : 's'}. Zoom in.`, () => openCity(b.item.id))
      }
      setGroups(0)
      box.current?.setAttribute('data-pins', '0')
      box.current?.setAttribute('data-bubbles', String(cur.byCity.size))
      return
    }
    box.current?.setAttribute('data-bubbles', '0')
    if (north) north.textContent = `${cur.cityName} · N ↑`
    const bounds = map.getBounds().pad(0.2)
    const selR = cur.sel === null ? null : (cur.pins.find((r) => r.l.id === cur.sel) ?? null)
    const inView = cur.pins.filter((r) => r !== selR && bounds.contains([r.l.lat!, r.l.lng!]))
    const gs = groupPins(
      inView.map((r) => {
        const p = map.latLngToContainerPoint([r.l.lat!, r.l.lng!])
        return { x: p.x, y: p.y, w: pillWidth(priceTag(r.l.mode, r.l.price)), item: r }
      }),
    )
    const taken: Box[] = []
    let pills = 0
    let nGroups = 0
    const addPill = (r: LRow, x: number, y: number, selected: boolean) => {
      const text = priceTag(r.l.mode, r.l.price)
      const w = pillWidth(text)
      const cx = Math.max(w / 2 + 4, Math.min(size.x - w / 2 - 4, x))
      const cy = Math.max(28, Math.min(size.y - 4, y))
      taken.push({ x: cx - w / 2, y: cy - 26, w, h: 24 })
      const m = Lf.marker(map.containerPointToLatLng([cx, cy]), {
        keyboard: true,
        zIndexOffset: selected ? 1000 : 0,
        riseOnHover: true,
        icon: Lf.divIcon({
          className: `lpin ${selected ? 'psel' : pinCls(r)}${hovRef.current === r.l.id ? ' hov' : ''}`,
          html: esc(text),
          iconSize: [w, 24],
          iconAnchor: [w / 2, 26],
        }),
      })
      m.on('click', () => setPop(r.l.id))
      m.on('mouseover', () => useData.getState().setHovListing(r.l.id))
      m.on('mouseout', () => useData.getState().setHovListing(null))
      m.addTo(layer)
      const el = m.getElement()
      if (el) el.dataset.id = String(r.l.id)
      aria(m, `${text}, ${r.l.code || 'Listing'}, ${r.place?.name ?? ''}`, () => setPop(r.l.id))
      pills++
    }
    for (const g of gs) {
      if (g.items.length === 1) {
        addPill(g.items[0], g.x, g.y, false)
        continue
      }
      nGroups++
      const ids = g.items.map((r) => r.l.id)
      taken.push({ x: g.x - 16, y: g.y - 28, w: 32, h: 32 })
      const m = Lf.marker(map.containerPointToLatLng([g.x, g.y]), {
        keyboard: true,
        icon: Lf.divIcon({ className: 'lgroup', html: String(g.items.length), iconSize: [32, 32], iconAnchor: [16, 28] }),
      })
      const open = () => {
        setLst({ mapGroup: ids })
        setMoved(true)
        setPop(null)
      }
      m.on('click', open)
      m.addTo(layer)
      aria(m, `${g.items.length} listings here. Zoom in.`, open)
    }
    if (selR) {
      const p = map.latLngToContainerPoint([selR.l.lat!, selR.l.lng!])
      addPill(selR, p.x, p.y, true)
    }
    // Place labels: the city's places under their centres, never over a pin, group or other label.
    const cands = cur.cityPlaces.map((pl) => {
      const p = map.latLngToContainerPoint([pl.lat, pl.lng])
      const w = pl.name.length * 6.2 + 4
      return { x: p.x - w / 2, y: p.y + 20 - 7, w, h: 14, item: pl.name }
    })
    for (const lb of placeLabels(cands, [...taken, ...controlBoxes(wrap.current, map.getContainer())], size)) {
      const el = document.createElement('span')
      el.className = 'mlab muted lplab'
      el.textContent = lb.item
      el.style.transform = `translate(${Math.round(lb.x)}px, ${Math.round(lb.y)}px)`
      labels.appendChild(el)
    }
    setGroups(nGroups)
    box.current?.setAttribute('data-pins', String(pills))
    box.current?.setAttribute('data-groups', String(nGroups))
  }

  const aria = (m: Leaflet.Marker, name: string, act: () => void) => {
    const el = m.getElement()
    if (!el) return
    el.setAttribute('role', 'button')
    el.setAttribute('aria-label', name)
    el.tabIndex = 0
    el.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault()
        e.stopPropagation()
        act()
      }
    })
  }

  // Hover from the cards: the pin gets the hover border without a redraw.
  const hovRef = useRef<number | null>(null)
  useEffect(() => {
    hovRef.current = hov
    const el = box.current
    if (!el) return
    el.querySelectorAll('.lpin.hov').forEach((x) => x.classList.remove('hov'))
    if (hov !== null) el.querySelector(`.lpin[data-id="${hov}"]`)?.classList.add('hov')
  }, [hov])

  // Re-fit when the city, the list or a clicked group changes (07 §3.1); a drag or zoom keeps its view until then.
  const sig = `${cityId}|${all.map((r) => r.l.id).join(',')}|${(lst.mapGroup ?? []).join(',')}`
  useEffect(() => {
    if (!lmap) return
    refit()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lmap, sig])

  // The selected listing redraws as the yellow pill; one picked from the list out of view pans to it.
  useEffect(() => {
    const s = st.current
    if (!s || !lmap) return
    if (selRow && pinned(selRow) && !s.map.getBounds().contains([selRow.l.lat!, selRow.l.lng!])) {
      s.auto = true
      s.map.panTo([selRow.l.lat!, selRow.l.lng!], { animate: false })
      s.auto = false
    }
    draw()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sel, lmap])

  useEffect(() => {
    st.current?.zm.setFull(full)
  }, [full, lmap])
  useEffect(() => {
    st.current?.map.invalidateSize()
  }, [height])

  // Escape closes the pop-up first (before the panel or full screen).
  useEffect(() => {
    if (pop === null) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.preventDefault()
      e.stopImmediatePropagation()
      const id = pop
      setPop(null)
      setTimeout(() => (box.current?.querySelector(`.lpin[data-id="${id}"]`) as HTMLElement | null)?.focus(), 0)
    }
    document.addEventListener('keydown', onKey, true)
    return () => document.removeEventListener('keydown', onKey, true)
  }, [pop])

  useEffect(() => {
    fns.current = { draw, openCity, nearestCity }
  })
  // A button came or went: place names make room for it (MAP-033).
  useEffect(() => {
    if (!lmap) return
    const raf = requestAnimationFrame(() => fns.current.draw())
    return () => cancelAnimationFrame(raf)
  }, [moved, full, lmap])
  const z = lmap ? lmap.getZoom() : 0
  const atMin = !!lmap && z <= lmap.getMinZoom() + 1e-6
  const noPlaces = !allView && !cityRows.length && !cityPlaces.length && !!city
  const popRow = pop === null ? null : (pins.find((r) => r.l.id === pop) ?? null)

  return (
    <>
      <div className="mapwrap lmapwrap" ref={wrap}>
        <div ref={box} className="mapbox zmap lmap" id="listingMap" style={full ? undefined : { height }} />
        {lmap && (
          <div className="lzoom">
            <button
              type="button"
              aria-label="Zoom in"
              disabled={!allView && z >= lmap.getMaxZoom() - 1e-6}
              onClick={() => {
                if (allView) {
                  const busiest = [...byCity.values()].sort((a, b) => b.rows.length - a.rows.length)[0]
                  openCity(busiest?.id ?? null)
                } else lmap.zoomIn(ZOOM_STEP)
              }}
            >
              +
            </button>
            <button
              type="button"
              aria-label="Zoom out"
              disabled={allView || (atMin && !many)}
              onClick={() => (atMin && many ? enterAll() : lmap.zoomOut(ZOOM_STEP))}
            >
              −
            </button>
          </div>
        )}
        <FullScreenButton full={full} onToggle={onFull} />
        <LayerTile />
        {!allView && moved && (
          <button
            type="button"
            className="btn sm mapbtn mapall"
            id="mapWhole"
            onClick={() => {
              setMoved(false)
              setLst({ mapGroup: null })
              live.current.group = null
              fitCity()
              box.current?.focus()
            }}
          >
            Show the whole city
          </button>
        )}
        {!allView && !moved && many && (
          <button type="button" className="btn sm mapbtn mapall" id="mapAllCities" onClick={enterAll}>
            Zoom out to all cities
          </button>
        )}
        {noPlaces && (
          <div className="mapmsg" role="status">
            No places saved for {city!.name} yet. Add one in Settings.
          </div>
        )}
        {popRow && lmap && <PopCard r={popRow} map={lmap} onClose={() => setPop(null)} />}
      </div>
      <MapLegend pins={pins} allView={allView} groups={groups} elsewhere={elsewhere} noPin={noPin} />
    </>
  )
}

const avg = (rows: LRow[]): [number, number] => [rows.reduce((a, r) => a + r.l.lat!, 0) / rows.length, rows.reduce((a, r) => a + r.l.lng!, 0) / rows.length]

/** The pop-up card (07 §3.4): above the pin, or below when there is no room. */
function PopCard({ r, map, onClose }: { r: LRow; map: Leaflet.Map; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null)
  const see = useRef<HTMLButtonElement>(null)
  const [h, setH] = useState(240)
  useEffect(() => {
    see.current?.focus({ preventScroll: true })
    if (ref.current) setH(ref.current.offsetHeight)
  }, [r.l.id])
  const open = () => {
    useData.getState().setSelListing(r.l.id)
    onClose()
  }
  const p = map.latLngToContainerPoint([r.l.lat!, r.l.lng!])
  const size = map.getSize()
  const W = 240
  const left = Math.max(8, Math.min(size.x - W - 8, p.x - W / 2))
  let top = p.y - 24 - 8 - h
  if (top < 8) top = p.y + 8
  top = Math.max(8, Math.min(size.y - h - 8, top))
  const facts = lFacts(r)
  return (
    <div ref={ref} className="lpop" id="lpop" role="dialog" aria-label="Listing on the map" style={{ left, top }}>
      <button type="button" className="lpopph" tabIndex={-1} aria-hidden="true" onClick={open}>
        {r.l.coverPhoto ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={r.l.coverPhoto.url} alt="" />
        ) : (
          <span className="none">
            <Icon name="camera" />
            No photos
          </span>
        )}
      </button>
      <button type="button" className="lpopx" aria-label="Close" onClick={onClose}>
        &times;
      </button>
      <div className="lpopbody">
        <strong>{lPriceText(r.l.mode, r.l.price)}</strong>
        {facts && <span>{facts}</span>}
        <span>
          {r.place?.name ?? ''}
          {r.l.propertyDetails ? ` · ${r.l.propertyDetails}` : ''}
        </span>
        <span className="muted">
          {r.l.code ? `${r.l.code} · ` : ''}
          {statusWord(r.l.status, r.l.mode)}
        </span>
        <button ref={see} type="button" className="btn primary" id="lpopSee" onClick={open}>
          See details
        </button>
      </div>
    </div>
  )
}

/** The legend and notes under the map (07 §3.5, §3.6). */
function MapLegend({ pins, allView, groups, elsewhere, noPin }: { pins: LRow[]; allView: boolean; groups: number; elsewhere: number; noPin: number }) {
  const kinds = new Set(pins.map((r) => (r.l.status === 'Closed' ? 'Closed' : r.l.status)))
  const keys = (
    [
      ['Active', 'Active', 'ka'],
      ['Reserved', 'Reserved', 'kr'],
      ['Off', 'Off market', 'ko'],
      ['Closed', 'Sold or leased', 'kc'],
    ] as const
  ).filter(([k]) => kinds.has(k))
  return (
    <div className="lmapfoot" id="lMapLegend">
      {!allView && keys.length >= 2 && (
        <div className="lkeys">
          {keys.map(([k, label, cls]) => (
            <span key={k} className={`lkey ${cls}`}>
              {label}
            </span>
          ))}
        </div>
      )}
      <MapHint />
      {allView && <span className="hint">Each bubble is a city and its number of listings. Click one to zoom in.</span>}
      {!allView && groups > 0 && <span className="hint">Numbered circles are listings close together. Click one to zoom in.</span>}
      {elsewhere > 0 && (
        <span className="hint">
          {elsewhere} more in other cities. Zoom out to see them.
        </span>
      )}
      {noPin > 0 && <span className="hint">{noPin} without a map pin are not shown.</span>}
    </div>
  )
}
