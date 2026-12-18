/**
 * Where a map's buttons and labels sit, in the map's own pixels, so place names stay clear of them
 * (MAP-027, MAP-033): the zoom box, the buttons, the layer tile, the note, the full screen card
 * and Leaflet's own corner (credits, scale bar, "N ↑").
 */
export type MapBox = { x: number; y: number; w: number; h: number }

const CONTROLS = '.lzoom, .mapbtn, .maptile, .mapmsg, .pickcap, .leaflet-control'
const GAP = 4

/** `wrap` holds the map element and its buttons; `skip` leaves some out. */
export function controlBoxes(wrap: HTMLElement | null, map: HTMLElement, selector = CONTROLS): MapBox[] {
  if (!wrap) return []
  const o = map.getBoundingClientRect()
  return [...wrap.querySelectorAll<HTMLElement>(selector)]
    .map((el) => el.getBoundingClientRect())
    .filter((r) => r.width > 0 && r.height > 0)
    .map((r) => ({ x: r.left - o.left - GAP, y: r.top - o.top - GAP, w: r.width + 2 * GAP, h: r.height + 2 * GAP }))
}

export const boxesHit = (a: MapBox, b: MapBox) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y

/** The empty-map note's top: 10 px, or just under the buttons it would touch there (CD-023). */
export function noteTop(note: { x: number; w: number; h: number }, buttons: readonly MapBox[], start = 10): number {
  let y = start
  for (const b of [...buttons].sort((p, q) => p.y - q.y)) if (boxesHit({ ...note, y }, b)) y = b.y + b.h + 4
  return y
}
