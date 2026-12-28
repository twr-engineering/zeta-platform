'use client'

import type * as Leaflet from 'leaflet'

/**
 * The one map base (v2 07 §1), used by every map. Plain Leaflet 1.9.4 created in an effect (never
 * on the server), OpenStreetMap tiles from the two env variables, metric scale and "N ↑".
 *
 * - `main` (Listings, Closed deals, the pick maps, the Settings place map): scroll zooms (about 1.22 times per 100 px, 2.7
 *   with Ctrl, a trackpad pinch), mouse drag moves, "+"/"−" keys and the app's zoom box zoom 1.6
 *   times, arrows move 90 px, no double-click zoom. On touch screens outside full screen two
 *   fingers move and pinch the map and one finger scrolls the page, with the note "Use two
 *   fingers to move the map." for 1.5 s.
 * - `static` (a locked pick map, the CMA map, the deal panel mini map): clicks only; the view is set
 *   by the screen.
 */
export type L = typeof Leaflet
export type MapKind = 'main' | 'static'

export const TILE_URL = process.env.NEXT_PUBLIC_TILE_URL || 'https://tile.openstreetmap.org/{z}/{x}/{y}.png'
export const TILE_ATTRIBUTION =
  process.env.NEXT_PUBLIC_TILE_ATTRIBUTION || '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
/** Leaflet's credit without its flag, the same on every map. */
export const LEAFLET_CREDIT = '<a href="https://leafletjs.com" title="A JavaScript library for interactive maps">Leaflet</a>'
/**
 * Satellite imagery from MapTiler (Julius, 2026-12-07). The key goes to the browser in the tile
 * URL, as MapTiler intends: restrict it to the app's domains in the MapTiler account. Without a key
 * there is no satellite layer and no toggle.
 */
export const MAPTILER_KEY = process.env.NEXT_PUBLIC_MAPTILER_KEY || ''
export const SATELLITE_URL = MAPTILER_KEY ? `https://api.maptiler.com/maps/satellite/256/{z}/{x}/{y}.jpg?key=${MAPTILER_KEY}` : ''
export const SATELLITE_ATTRIBUTION =
  '<a href="https://www.maptiler.com/copyright/" target="_blank" rel="noopener">&copy; MapTiler</a> <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">&copy; OpenStreetMap contributors</a>'
export type MapLayer = 'map' | 'satellite'
const LAYER_KEY = 'zetaComps.mapLayer'
/** The layer last picked on this device (every map follows it). */
export function savedLayer(): MapLayer {
  if (!SATELLITE_URL) return 'map'
  try {
    return localStorage.getItem(LAYER_KEY) === 'satellite' ? 'satellite' : 'map'
  } catch {
    return 'map'
  }
}
export function saveLayer(l: MapLayer) {
  try {
    localStorage.setItem(LAYER_KEY, l)
  } catch {
    // Blocked storage: the choice lasts until the page closes.
  }
  window.dispatchEvent(new Event('zeta:maplayer'))
}

/** With nothing to show (§9.1). */
export const DEFAULT_VIEW = { center: [8.477, 124.647] as [number, number], zoom: 14 }
/** One zoom box press or key: 1.6 times (log2 1.6, v2 07 §1). */
export const ZOOM_STEP = Math.log2(1.6)
/** Zoom levels per 100 px of wheel: 1.22 times, or 2.7 times with Ctrl (a trackpad pinch). */
export const WHEEL_STEP = Math.log2(1.22)
export const WHEEL_CTRL_STEP = Math.log2(2.7)
export const TWO_FINGER_NOTE = 'Use two fingers to move the map.'
const HINT_KEY = 'zetaComps.mapHint'

/** A theme color for canvas drawing, which cannot use var() (§9.1). */
export const cssVar = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim() || '#888'

export const coarse = () => typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches

/** Wheel pixels from a WheelEvent in any delta mode (lines are 16 px, pages 800 px). */
export const wheelPx = (e: { deltaY: number; deltaMode: number }) => e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 800 : 1)
/** Zoom change for a wheel movement (v2 07 §1, MAP-002): down zooms out, Ctrl zooms faster. */
export const wheelZoom = (px: number, ctrl: boolean) => (-px / 100) * (ctrl ? WHEEL_CTRL_STEP : WHEEL_STEP)

/** Has the map hint been dismissed on this device (v2 07 §1)? */
export function hintSeen(): boolean {
  try {
    return localStorage.getItem(HINT_KEY) === 'seen'
  } catch {
    return false
  }
}
function markHintSeen() {
  try {
    localStorage.setItem(HINT_KEY, 'seen')
  } catch {
    // Private windows or blocked storage: the hint just shows again next time.
  }
  window.dispatchEvent(new Event('zeta:maphint'))
}

export type ZetaMap = {
  map: Leaflet.Map
  /** Streets or satellite (only when a MapTiler key is set). */
  setLayer: (l: MapLayer) => void
  /** Full screen on or off: on touch screens one finger moves the map only in full screen. */
  setFull: (on: boolean) => void
  destroy: () => void
}

export function createZetaMap(L: L, el: HTMLElement, label: string, kind: MapKind = 'main'): ZetaMap {
  el.tabIndex = kind === 'main' ? 0 : -1
  el.setAttribute('aria-label', label)
  el.setAttribute('role', 'region')
  const touch = coarse()
  const main = kind === 'main'
  const map = L.map(el, {
    zoomControl: false,
    attributionControl: false,
    zoomSnap: 0,
    zoomDelta: ZOOM_STEP,
    doubleClickZoom: false,
    boxZoom: false,
    scrollWheelZoom: false,
    dragging: main && !touch,
    touchZoom: main,
    keyboard: main,
    keyboardPanDelta: 90,
    tapHold: false,
  })
  // Canvas markers are not in the DOM: tests and debugging reach the map through its own element.
  ;(el as HTMLElement & { __map?: Leaflet.Map }).__map = map
  const streets = L.tileLayer(TILE_URL, { maxZoom: 19, attribution: TILE_ATTRIBUTION })
  const satellite = SATELLITE_URL ? L.tileLayer(SATELLITE_URL, { maxZoom: 19, attribution: SATELLITE_ATTRIBUTION, crossOrigin: true }) : null
  let layer: MapLayer = savedLayer()
  ;(layer === 'satellite' && satellite ? satellite : streets).addTo(map)
  el.classList.toggle('sat', layer === 'satellite' && !!satellite)
  const setLayer = (next: MapLayer) => {
    if (!satellite || next === layer) return
    map.removeLayer(next === 'satellite' ? streets : satellite)
    ;(next === 'satellite' ? satellite : streets).addTo(map)
    el.classList.toggle('sat', next === 'satellite')
    layer = next
  }
  const onLayer = () => setLayer(savedLayer())
  window.addEventListener('zeta:maplayer', onLayer)
  L.control.attribution({ position: 'bottomleft', prefix: LEAFLET_CREDIT }).addTo(map)
  L.control.scale({ metric: true, imperial: false, position: 'bottomleft', maxWidth: 100 }).addTo(map)
  const north = new (L.Control.extend({
    onAdd: () => {
      const n = L.DomUtil.create('div', 'mapnorth')
      n.textContent = 'N ↑'
      n.setAttribute('aria-hidden', 'true')
      return n
    },
  }))({ position: 'bottomleft' })
  north.addTo(map)

  const ro = new ResizeObserver(() => map.invalidateSize())
  ro.observe(el)
  const off: (() => void)[] = [() => ro.disconnect()]
  const on = <K extends keyof HTMLElementEventMap>(type: K, fn: (e: HTMLElementEventMap[K]) => void, opts?: AddEventListenerOptions) => {
    el.addEventListener(type, fn as EventListener, opts)
    off.push(() => el.removeEventListener(type, fn as EventListener, opts))
  }

  let full = false
  if (main) {
    // The wheel always zooms around the pointer, batched to one frame (MAP-002).
    let pending = 0
    let at: Leaflet.Point | null = null
    let raf = 0
    on(
      'wheel',
      (e) => {
        e.preventDefault()
        pending += wheelZoom(wheelPx(e), e.ctrlKey)
        at = map.mouseEventToContainerPoint(e as unknown as MouseEvent)
        markHintSeen()
        if (raf) return
        raf = requestAnimationFrame(() => {
          raf = 0
          const z = Math.max(map.getMinZoom(), Math.min(map.getMaxZoom(), map.getZoom() + pending))
          pending = 0
          if (at) map.setZoomAround(at, z, { animate: false })
        })
      },
      { passive: false },
    )
    map.on('dragstart', markHintSeen)
    on('keydown', (e) => {
      if (e.target === el && /^(Arrow|\+|-|=|_)/.test(e.key)) markHintSeen()
    })

    // Touch outside full screen: one finger scrolls the page (touch-action pan-y), two move and
    // pinch the map (Leaflet's touch zoom also pans). One finger moving shows the note once.
    if (touch) {
      const note = L.DomUtil.create('div', 'mapnote', el)
      note.textContent = TWO_FINGER_NOTE
      note.setAttribute('aria-hidden', 'true')
      let shown = false
      let timer: ReturnType<typeof setTimeout> | undefined
      on(
        'touchstart',
        (e) => {
          if (e.touches.length >= 2) {
            note.classList.remove('on')
            markHintSeen()
          }
          if (e.touches.length === 1) shown = false
        },
        { passive: true },
      )
      on(
        'touchmove',
        (e) => {
          if (full || e.touches.length !== 1 || shown) return
          shown = true
          note.classList.add('on')
          clearTimeout(timer)
          timer = setTimeout(() => note.classList.remove('on'), 1500)
        },
        { passive: true },
      )
      off.push(() => clearTimeout(timer))
    }
  }

  off.push(() => window.removeEventListener('zeta:maplayer', onLayer))

  return {
    map,
    setLayer,
    setFull: (v) => {
      full = v
      if (main && touch) {
        if (v) map.dragging.enable()
        else map.dragging.disable()
      }
      el.classList.toggle('full', v)
      setTimeout(() => map.invalidateSize(), 0)
    },
    destroy: () => {
      for (const f of off) f()
      map.remove()
    },
  }
}

/** Hides labels that would overlap one already placed or a `blocked` box (the map's buttons, the pin); `first` is placed before the rest (§9.3). */
export function declutter(labels: HTMLElement[], first?: HTMLElement | null, blocked: readonly DOMRect[] = []) {
  const order = first ? [first, ...labels.filter((l) => l !== first)] : labels
  const placed: DOMRect[] = [...blocked]
  for (const l of order) {
    l.style.visibility = 'visible'
    const r = l.getBoundingClientRect()
    if (placed.some((p) => r.left < p.right && r.right > p.left && r.top < p.bottom && r.bottom > p.top)) l.style.visibility = 'hidden'
    else placed.push(r)
  }
}
