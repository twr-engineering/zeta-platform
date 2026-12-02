/**
 * Pixel geometry for the Listings map (v2 PRD 07 §2, §3): price pill widths, grouping pins that
 * would overlap on screen, place labels that never cover anything, and city bubbles moved off
 * each other. Pure, in container pixels, so they can be unit tested.
 */

export type Pt = { x: number; y: number }
export type Box = { x: number; y: number; w: number; h: number }

/** A price pill's width from its text (07 §2). */
export const pillWidth = (text: string) => text.length * 6.9 + 18

export type PinIn<T> = Pt & { w: number; item: T }
export type Group<T> = Pt & { w: number; items: T[] }

/**
 * `groupPins` (07 §2): sorted by y then x, a pin joins the first group whose centre is within
 * `(groupWidth + pinWidth) / 2 + 2` across and 24 down; a group's centre is the mean of its
 * members; a group of 2 or more is at least 34 wide.
 */
export function groupPins<T>(pins: readonly PinIn<T>[]): Group<T>[] {
  const sorted = [...pins].sort((a, b) => a.y - b.y || a.x - b.x)
  const groups: (Group<T> & { sx: number; sy: number; pw: number })[] = []
  for (const p of sorted) {
    const g = groups.find((g) => Math.abs(g.x - p.x) <= (g.w + p.w) / 2 + 2 && Math.abs(p.y - g.y) <= 24)
    if (!g) {
      groups.push({ x: p.x, y: p.y, w: p.w, items: [p.item], sx: p.x, sy: p.y, pw: p.w })
      continue
    }
    g.items.push(p.item)
    g.sx += p.x
    g.sy += p.y
    g.x = g.sx / g.items.length
    g.y = g.sy / g.items.length
    g.w = Math.max(34, g.w)
  }
  return groups.map(({ x, y, w, items }) => ({ x, y, w: items.length > 1 ? Math.max(34, w) : w, items }))
}

const hit = (a: Box, b: Box) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y

/** `placeLabels` (07 §2, §3.3): a label is skipped when it overlaps a box already taken or comes within `edge` of the map's sides. */
export function placeLabels<T>(cands: readonly (Box & { item: T })[], taken: readonly Box[], size: { x: number; y: number }, edge = 20): (Box & { item: T })[] {
  const boxes = [...taken]
  const out: (Box & { item: T })[] = []
  for (const c of cands) {
    if (c.x < edge || c.y < edge || c.x + c.w > size.x - edge || c.y + c.h > size.y - edge) continue
    if (boxes.some((b) => hit(b, c))) continue
    boxes.push(c)
    out.push(c)
  }
  return out
}

/**
 * City bubbles (07 §3.5): busiest first; one that would overlap a placed bubble moves to the first
 * free spot of above, below, right, left, further above, further below, upper right, lower left.
 * `moved` says whether a line joins it to its real point.
 */
export function placeBubbles<T>(items: readonly (Pt & { w: number; n: number; item: T })[], h = 30): (Box & { item: T; at: Pt; moved: boolean })[] {
  const sorted = [...items].sort((a, b) => b.n - a.n)
  const placed: Box[] = []
  const out: (Box & { item: T; at: Pt; moved: boolean })[] = []
  for (const b of sorted) {
    const dx = b.w / 2 + 8
    const dy = h + 8
    const tries: Pt[] = [
      { x: 0, y: 0 },
      { x: 0, y: -dy },
      { x: 0, y: dy },
      { x: b.w + 8, y: 0 },
      { x: -(b.w + 8), y: 0 },
      { x: 0, y: -2 * dy },
      { x: 0, y: 2 * dy },
      { x: dx, y: -dy },
      { x: -dx, y: dy },
    ]
    let spot = tries[0]
    let box: Box = { x: b.x - b.w / 2, y: b.y - h / 2, w: b.w, h }
    for (const t of tries) {
      const c = { x: b.x + t.x - b.w / 2, y: b.y + t.y - h / 2, w: b.w, h }
      if (!placed.some((p) => hit(p, c))) {
        spot = t
        box = c
        break
      }
    }
    placed.push(box)
    out.push({ ...box, item: b.item, at: { x: b.x, y: b.y }, moved: spot.x !== 0 || spot.y !== 0 })
  }
  return out
}

/** A bubble's width: the city name without " City" and its count (07 §3.5), about 7.6 px per letter. */
export const bubbleWidth = (name: string, n: number) => (name.length + String(n).length + 1) * 7.6 + 24

/** "Cagayan de Oro City" → "Cagayan de Oro". */
export const shortCity = (name: string) => name.replace(/ City$/, '')

/**
 * Which city the map shows (07 §3.1): the selected listing's; else the last one zoomed into; else
 * the one with the most pinned listings in the list (ties by name); else the fallback.
 */
export function mapCity(o: { selected: number | null; remembered: number | null; counts: readonly { id: number; name: string; n: number }[]; fallback: number | null }): number | null {
  if (o.selected !== null) return o.selected
  if (o.remembered !== null) return o.remembered
  const best = [...o.counts].filter((c) => c.n > 0).sort((a, b) => b.n - a.n || a.name.localeCompare(b.name))[0]
  return best ? best.id : o.fallback
}
