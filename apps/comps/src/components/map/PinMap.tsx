'use client'

import 'leaflet/dist/leaflet.css'

import type * as Leaflet from 'leaflet'
import { useEffect, useRef, useState } from 'react'

import { pinText } from '@/lib/format'

import { controlBoxes } from './controls'
import { FullScreenButton, LayerTile, ZoomBox } from './MapControls'
import { createZetaMap, cssVar, declutter, DEFAULT_VIEW, type L, type ZetaMap } from './zetaMap'

export type LatLng = { lat: number; lng: number }
export type MapPlace = { id: number; name: string; lat: number; lng: number }
/** The view a person moved the map to; null while it still follows the form. */
export type PinView = { lat: number; lng: number; zoom: number } | null
export type PinViewStore = { get: () => PinView; set: (v: PinView) => void }
/** A place outside the map to keep its moved view in. */
export function pinViewStore(): PinViewStore {
  let v: PinView = null
  return { get: () => v, set: (x) => void (v = x) }
}

const LABEL = 'Map to place the pin. Click the spot of the property. Drag or use the arrow keys to move it. Scroll or use the plus and minus buttons to zoom.'

/**
 * The pick map of the listing form and the closed deal form (CR-01, issue #67; MAP-015, MAP-024 to
 * MAP-030). A click or tap that is not a drag puts the pin. It moves, zooms and goes full screen
 * like the other maps. Its first view fits the places, the dots and the pin (padding 40 px, at most
 * zoom 17) and follows the form until someone moves the map; from then on it keeps their view, and
 * `fitLabel` ("Show the whole city") brings the first one back. A pin typed or pasted outside a moved
 * view centres the map on it. Places are 8 px squares with their names above (the chosen one first),
 * other pins faint dots, the pin a yellow dot with an ink ring.
 */
export function PinMap({
  pin,
  places,
  dots,
  chosenId,
  fitLabel,
  area,
  onPick,
  view,
  locked = false,
}: {
  pin: LatLng | null
  places: MapPlace[]
  dots: LatLng[]
  chosenId: number | null
  fitLabel: string
  /** The city in the corner label, "{city} · N ↑". */
  area?: string
  onPick: (p: LatLng) => void
  /** Kept by the screen, so leaving a form step and coming back keeps a moved view. */
  view?: PinViewStore
  /** A deal from a sold listing: the map shows the pin but takes no clicks (v2 06c §5.3). */
  locked?: boolean
}) {
  const wrap = useRef<HTMLDivElement>(null)
  const box = useRef<HTMLDivElement>(null)
  const st = useRef<{
    L: L
    map: Leaflet.Map
    zm: ZetaMap
    ctx: Leaflet.LayerGroup
    pin: Leaflet.CircleMarker | null
    labels: HTMLElement[]
    chosen: HTMLElement | null
    /** Set while the app moves the map, so only a person's move counts. */
    auto: boolean
    moved: boolean
  } | null>(null)
  const [lmap, setLmap] = useState<Leaflet.Map | null>(null)
  const [moved, setMoved] = useState(false)
  const [full, setFull] = useState(false)
  const pick = useRef(onPick)
  const data = useRef({ pin, places, dots, chosenId, area })
  useEffect(() => {
    pick.current = onPick
    data.current = { pin, places, dots, chosenId, area }
  })

  // ----- place names: never under a button, the pin or another name (MAP-027, MAP-033) -----
  const tidy = () => {
    const s = st.current
    if (!s || !box.current) return
    const o = box.current.getBoundingClientRect()
    const blocked = controlBoxes(wrap.current, box.current).map((b) => new DOMRect(b.x + o.left, b.y + o.top, b.w, b.h))
    const p = data.current.pin
    if (p) {
      const c = s.map.latLngToContainerPoint([p.lat, p.lng])
      blocked.push(new DOMRect(c.x - 10 + o.left, c.y - 10 + o.top, 20, 20))
    }
    declutter(s.labels, s.chosen, blocked)
  }
  const tidySoon = () => requestAnimationFrame(() => st.current && tidy())

  const draw = () => {
    const s = st.current
    if (!s) return
    const { L: Lf, ctx } = s
    const { places: pl, dots: ds, chosenId: cid, area: city } = data.current
    ctx.clearLayers()
    const renderer = Lf.canvas()
    const muted = cssVar('--muted')
    for (const d of ds) Lf.circleMarker([d.lat, d.lng], { renderer, radius: 3.5, stroke: false, fillColor: muted, fillOpacity: 0.5, interactive: false }).addTo(ctx)
    s.labels = []
    s.chosen = null
    for (const p of pl) {
      const chosen = p.id === cid
      const el = document.createElement('div')
      el.className = 'mplace' + (chosen ? ' on' : '')
      const sq = document.createElement('i')
      const lab = document.createElement('span')
      lab.textContent = p.name
      el.append(lab, sq)
      Lf.marker([p.lat, p.lng], { icon: Lf.divIcon({ className: 'mplacei', html: el, iconSize: [0, 0] }), interactive: false, keyboard: false }).addTo(ctx)
      s.labels.push(lab)
      if (chosen) s.chosen = lab
    }
    const north = s.map.getContainer().querySelector('.mapnorth')
    if (north) north.textContent = city ? `${city} · N ↑` : 'N ↑'
    tidySoon()
  }

  // ----- views -----
  /** The app's own move: never counts as a person's. */
  const quietly = (fn: (m: Leaflet.Map) => void) => {
    const s = st.current
    if (!s) return
    // Nested calls (a resize inside a full screen switch) must not end the outer one early.
    const was = s.auto
    s.auto = true
    // A zoom still gliding (0.25 s after "+") would put its own view back when it ends: end it now.
    ;(s.map as Leaflet.Map & { _onZoomTransitionEnd?: () => void })._onZoomTransitionEnd?.()
    fn(s.map)
    s.auto = was
  }
  const fit = () => {
    const s = st.current
    if (!s) return
    const { places: pl, dots: ds, pin: p } = data.current
    const pts: [number, number][] = [...pl, ...ds, ...(p ? [p] : [])].map((x) => [x.lat, x.lng])
    quietly((m) => {
      m.setMinZoom(0)
      if (pts.length) m.fitBounds(s.L.latLngBounds(pts), { padding: [40, 40], maxZoom: 17, animate: false })
      else m.setView(DEFAULT_VIEW.center, DEFAULT_VIEW.zoom, { animate: false })
      m.setMinZoom(Math.max(0, m.getZoom() - 1))
      m.setMaxZoom(19)
    })
    s.moved = false
    view?.set(null)
    setMoved(false)
    tidySoon()
  }

  const setPin = () => {
    const s = st.current
    if (!s) return
    const p = data.current.pin
    const el = s.map.getContainer()
    if (!p) {
      if (s.pin) s.map.removeLayer(s.pin)
      s.pin = null
      el.removeAttribute('data-pin')
      return
    }
    if (!s.pin) s.pin = s.L.circleMarker([p.lat, p.lng], { radius: 8.5, color: cssVar('--ink'), weight: 2, fillColor: cssVar('--brand'), fillOpacity: 1, interactive: false }).addTo(s.map)
    else s.pin.setLatLng([p.lat, p.lng])
    el.setAttribute('data-pin', `${p.lat},${p.lng}`)
  }

  // Create once; remove on unmount.
  useEffect(() => {
    let destroy: (() => void) | null = null
    let dead = false
    void import('leaflet').then((mod) => {
      if (dead || !box.current) return
      const Lf = (mod.default ?? mod) as L
      const zm = createZetaMap(Lf, box.current, LABEL, locked ? 'static' : 'main')
      destroy = zm.destroy
      const map = zm.map
      const ctx = Lf.layerGroup().addTo(map)
      st.current = { L: Lf, map, zm, ctx, pin: null, labels: [], chosen: null, auto: false, moved: false }
      draw()
      setPin()
      const kept = view?.get() ?? null
      fit()
      if (kept) {
        quietly((m) => m.setView([kept.lat, kept.lng], kept.zoom, { animate: false }))
        st.current.moved = true
        view?.set(kept)
        setMoved(true)
      }
      // A drag never moves the pin (MAP-015). Leaflet drops the click after its own drags, but ignores
      // a drag begun while a zoom is still gliding and then sends the click: measure it here.
      if (!locked) {
        let down: Leaflet.Point | null = null
        map.on('mousedown', (e: Leaflet.LeafletMouseEvent) => {
          down = e.containerPoint
        })
        map.on('click', (e: Leaflet.LeafletMouseEvent) => {
          const dragged = down !== null && down.distanceTo(e.containerPoint) > 5
          down = null
          if (!dragged) pick.current({ lat: e.latlng.lat, lng: e.latlng.lng })
        })
      }
      map.on('movestart zoomstart', () => {
        const s = st.current
        if (!s || s.auto || s.moved) return
        s.moved = true
        setMoved(true)
      })
      map.on('moveend zoomend', () => {
        const s = st.current
        if (s?.moved && view) {
          const c = map.getCenter()
          view.set({ lat: c.lat, lng: c.lng, zoom: map.getZoom() })
        }
        tidySoon()
      })
      // The box grows and shrinks with the fields beside it: an unmoved map fits again.
      map.on('resize', () => (st.current && !st.current.moved && !st.current.auto ? fit() : tidySoon()))
      setLmap(map)
    })
    return () => {
      dead = true
      destroy?.()
      st.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // The places or the dots changed: an unmoved map follows them.
  const sig = `${places.map((p) => p.id).join(',')}|${dots.length}|${area ?? ''}`
  useEffect(() => {
    draw()
    if (st.current && !st.current.moved) fit()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig, chosenId])

  // The pin: an unmoved map fits again; a moved one stays, unless the pin is out of view (MAP-028).
  useEffect(() => {
    setPin()
    const s = st.current
    if (!s) return
    if (!s.moved) fit()
    else if (pin && !s.map.getBounds().contains([pin.lat, pin.lng])) quietly((m) => m.setView([pin.lat, pin.lng], m.getZoom(), { animate: false }))
    tidySoon()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pin?.lat, pin?.lng])

  useEffect(() => {
    tidySoon()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [moved, full, lmap])

  // Canvas dots read the theme colors: redraw when the scheme changes (§9.1).
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    const fn = () => {
      const s = st.current
      if (s?.pin) {
        s.map.removeLayer(s.pin)
        s.pin = null
      }
      draw()
      setPin()
    }
    mq.addEventListener('change', fn)
    return () => mq.removeEventListener('change', fn)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // ----- full screen (MAP-026): the same centre and zoom going in and out -----
  useEffect(() => {
    const s = st.current
    if (!s || !lmap) return
    const c = s.map.getCenter()
    const z = s.map.getZoom()
    s.zm.setFull(full)
    quietly((m) => {
      m.invalidateSize({ animate: false })
      m.setView(c, z, { animate: false })
    })
  }, [full, lmap])
  const leaveFull = () => {
    setFull(false)
    setTimeout(() => wrap.current?.querySelector<HTMLElement>('.mapfull')?.focus(), 0)
  }
  useEffect(() => {
    if (!full) return
    document.body.style.overflow = 'hidden'
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || document.querySelector('dialog[open]')) return
      e.preventDefault()
      leaveFull()
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = ''
      document.removeEventListener('keydown', onKey)
    }
  }, [full])

  return (
    <div ref={wrap} className={'pinwrap' + (locked ? ' locked' : '') + (full ? ' full' : '')}>
      <div ref={box} className="zmap pinmap pickable" data-testid="pinmap" />
      {!locked && lmap && (
        <>
          {(full || moved) && (
            <div className="picktl">
              {full && (
                <p className="pickcap" id="pickCap">
                  <span>Zoom in and click the exact spot of the property.</span>
                  {pin && <span className="mono">Pin {pinText(pin.lat, pin.lng)}</span>}
                </p>
              )}
              {moved && (
                <button
                  type="button"
                  className="btn sm mapbtn"
                  id="pickFit"
                  onClick={() => {
                    fit()
                    box.current?.focus()
                  }}
                >
                  {fitLabel}
                </button>
              )}
            </div>
          )}
          <FullScreenButton full={full} onToggle={() => (full ? leaveFull() : setFull(true))} />
          <ZoomBox map={lmap} />
          <LayerTile />
        </>
      )}
    </div>
  )
}
