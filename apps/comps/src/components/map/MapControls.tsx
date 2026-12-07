'use client'

import type * as Leaflet from 'leaflet'
import { useEffect, useState, useSyncExternalStore } from 'react'

import { coarse, hintSeen, saveLayer, savedLayer, SATELLITE_URL, ZOOM_STEP } from './zetaMap'

/**
 * The app's zoom box (v2 05 §7): bottom right, "+" and "−" at 1.6 times per press, each disabled
 * at its limit.
 */
export function ZoomBox({ map }: { map: Leaflet.Map }) {
  const [, setTick] = useState(0)
  useEffect(() => {
    const fn = () => setTick((t) => t + 1)
    map.on('zoomend zoomlevelschange', fn)
    return () => {
      map.off('zoomend zoomlevelschange', fn)
    }
  }, [map])
  const z = map.getZoom()
  return (
    <div className="lzoom">
      <button type="button" aria-label="Zoom in" disabled={z >= map.getMaxZoom() - 1e-6} onClick={() => map.zoomIn(ZOOM_STEP)}>
        +
      </button>
      <button type="button" aria-label="Zoom out" disabled={z <= map.getMinZoom() + 1e-6} onClick={() => map.zoomOut(ZOOM_STEP)}>
        −
      </button>
    </div>
  )
}

/** "Full screen" / "Exit full screen" (v2 07 §1), top right. */
export function FullScreenButton({ full, onToggle }: { full: boolean; onToggle: () => void }) {
  return (
    <button type="button" className="btn sm mapbtn mapfull" id="mapFull" aria-pressed={full} onClick={onToggle}>
      <svg viewBox="0 0 24 24" aria-hidden="true">
        {full ? <path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" /> : <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />}
      </svg>
      {full ? 'Exit full screen' : 'Full screen'}
    </button>
  )
}

const subscribe = (fn: () => void) => {
  window.addEventListener('zeta:maphint', fn)
  window.addEventListener('storage', fn)
  return () => {
    window.removeEventListener('zeta:maphint', fn)
    window.removeEventListener('storage', fn)
  }
}

/**
 * The map hint under the Listings and Closed deals maps (v2 07 §1): until the first drag, zoom or
 * key move on this device (`localStorage` `zetaComps.mapHint`).
 */
export function MapHint() {
  const seen = useSyncExternalStore(subscribe, hintSeen, () => true)
  const touch = useSyncExternalStore(subscribe, coarse, () => false)
  if (seen) return null
  return (
    <span className="hint" id="mapMoveHint">
      {touch ? 'Use two fingers to move the map. Pinch or use + and − to zoom.' : 'Drag the map to move around. Scroll, pinch or use + and − to zoom.'}
    </span>
  )
}

const subscribeLayer = (fn: () => void) => {
  window.addEventListener('zeta:maplayer', fn)
  window.addEventListener('storage', fn)
  return () => {
    window.removeEventListener('zeta:maplayer', fn)
    window.removeEventListener('storage', fn)
  }
}

/**
 * "Satellite" / "Map" (Julius, 2026-12-07): switches every map between streets and MapTiler
 * satellite imagery, kept on this device. Hidden when no MapTiler key is set.
 */
export function LayerToggle({ className = '' }: { className?: string }) {
  const layer = useSyncExternalStore(subscribeLayer, savedLayer, () => 'map' as const)
  if (!SATELLITE_URL) return null
  const sat = layer === 'satellite'
  return (
    <button
      type="button"
      className={`btn sm mapbtn maplayer ${className}`}
      aria-pressed={sat}
      onClick={() => saveLayer(sat ? 'map' : 'satellite')}
      title={sat ? 'Show the street map' : 'Show satellite imagery'}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true">
        {sat ? <path d="M9 4 3 6.5v13.5l6-2.5 6 2.5 6-2.5V4l-6 2.5zM9 4v13.5M15 6.5V20" /> : <><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3z" /></>}
      </svg>
      {sat ? 'Map' : 'Satellite'}
    </button>
  )
}
