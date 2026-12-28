'use client'

import 'leaflet/dist/leaflet.css'

import type * as Leaflet from 'leaflet'
import { useEffect, useRef, useState } from 'react'

import { LEAFLET_CREDIT, TILE_ATTRIBUTION, TILE_URL, type L } from '@/components/map/zetaMap'
import { WEB_RADIUS_M, webCenter, webWord, type WebMove } from '@/lib/listings/website'

type Pin = { lat: number; lng: number }

/**
 * "What the website will show" in step 2 (issue #120 A1): a still map with the circle, or the pin.
 * Both use the same scale, so they can be compared.
 */
export function WebPreview({ pin, exact, move }: { pin: Pin | null; exact: boolean; move: WebMove }) {
  return (
    <div>
      <span className="lfwebt">What the website will show</span>
      <div className="lfwebmap">
        {pin ? <WebMap lat={pin.lat} lng={pin.lng} exact={exact} east={move[0]} north={move[1]} /> : <p className="lfwebno">Add the map pin to see this.</p>}
      </div>
    </div>
  )
}

function WebMap({ lat, lng, exact, east, north }: Pin & { exact: boolean; east: number; north: number }) {
  const box = useRef<HTMLDivElement>(null)
  const [base, setBase] = useState<{ Lf: L; map: Leaflet.Map } | null>(null)

  useEffect(() => {
    let dead = false
    let map: Leaflet.Map | null = null
    void import('leaflet').then((mod) => {
      if (dead || !box.current) return
      const Lf = (mod.default ?? mod) as L
      map = Lf.map(box.current, {
        dragging: false,
        scrollWheelZoom: false,
        touchZoom: false,
        doubleClickZoom: false,
        boxZoom: false,
        keyboard: false,
        zoomControl: false,
        attributionControl: false,
        zoomSnap: 0,
        fadeAnimation: false,
      })
      Lf.control.attribution({ position: 'topright', prefix: LEAFLET_CREDIT }).addTo(map)
      Lf.tileLayer(TILE_URL, { maxZoom: 19, attribution: TILE_ATTRIBUTION }).addTo(map)
      setBase({ Lf, map })
    })
    return () => {
      dead = true
      map?.remove()
    }
  }, [])

  useEffect(() => {
    if (!base || !box.current) return
    const { Lf, map } = base
    const el = box.current
    const at = exact ? { lat, lng } : webCenter({ lat, lng }, [east, north])
    const show = () => {
      map.invalidateSize({ animate: false })
      // The circle fills the height but for a 6% margin above and below.
      const pxPerM = ((el.clientHeight || 220) * 0.44) / WEB_RADIUS_M
      map.setView(at, Math.min(18, Math.log2(156543.03392 * Math.cos((at.lat * Math.PI) / 180) * pxPerM)), { animate: false })
    }
    show()
    const mark = exact
      ? Lf.circleMarker(at, { radius: 11, color: '#000000', weight: 2.5, fillColor: '#FEDD00', fillOpacity: 1, interactive: false, className: 'webspot' })
      : Lf.circle(at, { radius: WEB_RADIUS_M, weight: 1.5, fillColor: '#FEDD00', fillOpacity: 0.28, interactive: false, className: 'webarea' })
    mark.addTo(map)
    const seen = new ResizeObserver(show)
    seen.observe(el)
    return () => {
      seen.disconnect()
      mark.remove()
    }
  }, [base, lat, lng, exact, east, north])

  return (
    <>
      <div
        ref={box}
        className="zmap minimap"
        id="lfWebMap"
        role="figure"
        aria-label={exact ? 'Map with a pin on the exact spot of the property' : 'Map with a circle about 600 m wide. The property is somewhere inside it, and no pin shows'}
      />
      <span className="lfwebcap" id="lfWebCap">
        {webWord(exact)}
      </span>
    </>
  )
}
