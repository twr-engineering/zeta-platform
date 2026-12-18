'use client'

import 'leaflet/dist/leaflet.css'

import type * as Leaflet from 'leaflet'
import { useEffect, useRef } from 'react'

import { LayerToggle } from './MapControls'
import { createZetaMap, cssVar, declutter, DEFAULT_VIEW, type L } from './zetaMap'

export type LatLng = { lat: number; lng: number }
export type MapPlace = { id: number; name: string; lat: number; lng: number }

/**
 * The pick map of the closed deal form (v2 07 §5): click-to-pin only (no drag, no wheel or pinch
 * zoom, no zoom box). Places as 8 px squares with their names above (the chosen one first, ink),
 * saved deals as faint dots, the pin as a yellow dot with an ink ring. The view fits the places,
 * the dots and the pin, padding 40 px, and fits again when the chosen place or the pin changes.
 */
export function PinMap({
  pin,
  places,
  dots,
  chosenId,
  label,
  onPick,
  locked = false,
}: {
  pin: LatLng | null
  places: MapPlace[]
  dots: LatLng[]
  chosenId: number | null
  label: string
  onPick: (p: LatLng) => void
  /** A deal from a sold listing: the map shows the pin but takes no clicks (v2 06c §5.3). */
  locked?: boolean
}) {
  const box = useRef<HTMLDivElement>(null)
  const st = useRef<{ L: L; map: Leaflet.Map; ctx: Leaflet.LayerGroup; pin: Leaflet.CircleMarker | null; labels: HTMLElement[]; chosen: HTMLElement | null } | null>(null)
  const pick = useRef(onPick)
  const data = useRef({ pin, places, dots, chosenId })
  useEffect(() => {
    pick.current = locked ? () => {} : onPick
    data.current = { pin, places, dots, chosenId }
  })

  const draw = () => {
    const s = st.current
    if (!s) return
    const { L: Lf, ctx } = s
    const { places: pl, dots: ds, chosenId: cid } = data.current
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
    requestAnimationFrame(() => st.current && declutter(st.current.labels, st.current.chosen))
  }

  const fit = () => {
    const s = st.current
    if (!s) return
    const { places: pl, dots: ds, pin: p } = data.current
    const pts: [number, number][] = [...pl.map((x) => [x.lat, x.lng] as [number, number]), ...ds.map((x) => [x.lat, x.lng] as [number, number])]
    if (p) pts.push([p.lat, p.lng])
    if (pts.length) s.map.fitBounds(s.L.latLngBounds(pts), { padding: [40, 40], maxZoom: 17, animate: false })
    else s.map.setView(DEFAULT_VIEW.center, DEFAULT_VIEW.zoom, { animate: false })
    requestAnimationFrame(() => st.current && declutter(st.current.labels, st.current.chosen))
  }

  const setPin = () => {
    const s = st.current
    if (!s) return
    const p = data.current.pin
    if (!p) {
      if (s.pin) s.map.removeLayer(s.pin)
      s.pin = null
      return
    }
    if (!s.pin) {
      s.pin = s.L.circleMarker([p.lat, p.lng], { radius: 8.5, color: cssVar('--ink'), weight: 2, fillColor: cssVar('--brand'), fillOpacity: 1, interactive: false }).addTo(s.map)
      s.map.getContainer().setAttribute('data-pin', `${p.lat},${p.lng}`)
    } else s.pin.setLatLng([p.lat, p.lng])
    s.map.getContainer().setAttribute('data-pin', `${p.lat},${p.lng}`)
  }

  // Create once; remove on unmount.
  useEffect(() => {
    let destroy: (() => void) | null = null
    let dead = false
    void import('leaflet').then((mod) => {
      if (dead || !box.current) return
      const Lf = (mod.default ?? mod) as L
      const made = createZetaMap(Lf, box.current, label, 'static')
      destroy = made.destroy
      const map = made.map
      const ctx = Lf.layerGroup().addTo(map)
      st.current = { L: Lf, map, ctx, pin: null, labels: [], chosen: null }
      map.on('click', (e: Leaflet.LeafletMouseEvent) => pick.current({ lat: e.latlng.lat, lng: e.latlng.lng }))
      draw()
      setPin()
      fit()
    })
    return () => {
      dead = true
      destroy?.()
      st.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    draw()
     
  }, [places, dots, chosenId])

  // The view refits when the chosen place or the pin changes (v2 07 §5).
  useEffect(() => {
    setPin()
    fit()
     
  }, [pin?.lat, pin?.lng, chosenId])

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
     
  }, [])

  return (
    <div className={'pinwrap' + (locked ? ' locked' : '')}>
      <div ref={box} className="zmap pinmap pickable" data-testid="pinmap" />
      {!locked && <LayerToggle className="pinlayer" />}
    </div>
  )
}
