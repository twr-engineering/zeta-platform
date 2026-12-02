import { describe, expect, it } from 'vitest'

import { bubbleWidth, groupPins, mapCity, pillWidth, placeBubbles, placeLabels, shortCity } from '@/lib/map/pins'

// v2 PRD 07 §2, §3: the Listings map's pixel geometry.
describe('pillWidth', () => {
  it('is text length × 6.9 + 18', () => expect(pillWidth('₱21.5M')).toBeCloseTo(6 * 6.9 + 18))
})

describe('groupPins (MAP-005, MAP-007)', () => {
  const w = pillWidth('₱9.5M')
  it('merges pins that would overlap and keeps far ones apart', () => {
    const g = groupPins([
      { x: 100, y: 100, w, item: 'a' },
      { x: 104, y: 102, w, item: 'b' },
      { x: 108, y: 99, w, item: 'c' },
      { x: 400, y: 100, w, item: 'd' },
    ])
    expect(g.map((x) => x.items.sort())).toEqual([['a', 'b', 'c'], ['d']])
    expect(g[0].x).toBeCloseTo(104)
  })
  it('does not group pins more than 24 px apart down', () => {
    expect(groupPins([{ x: 100, y: 100, w, item: 1 }, { x: 100, y: 125, w, item: 2 }])).toHaveLength(2)
  })
  it('a group of two is at least 34 wide', () => {
    expect(groupPins([{ x: 0, y: 0, w: 20, item: 1 }, { x: 5, y: 0, w: 20, item: 2 }])[0].w).toBe(34)
  })
})

describe('placeLabels (07 §3.3)', () => {
  const size = { x: 500, y: 400 }
  it('skips labels over taken boxes, over each other and near the edges', () => {
    const out = placeLabels(
      [
        { x: 100, y: 100, w: 60, h: 14, item: 'over a pin' },
        { x: 200, y: 200, w: 60, h: 14, item: 'free' },
        { x: 210, y: 205, w: 60, h: 14, item: 'over a label' },
        { x: 5, y: 300, w: 60, h: 14, item: 'at the edge' },
      ],
      [{ x: 90, y: 95, w: 50, h: 22 }],
      size,
    )
    expect(out.map((l) => l.item)).toEqual(['free'])
  })
})

describe('placeBubbles (07 §3.5)', () => {
  it('puts the busiest first and moves an overlapping bubble above', () => {
    const out = placeBubbles([
      { x: 100, y: 100, w: 120, n: 2, item: 'Iligan' },
      { x: 100, y: 100, w: 140, n: 9, item: 'Cagayan de Oro' },
    ])
    expect(out[0]).toMatchObject({ item: 'Cagayan de Oro', moved: false })
    expect(out[1]).toMatchObject({ item: 'Iligan', moved: true })
    expect(out[1].y).toBeLessThan(out[0].y)
  })
  it('names cities without " City"', () => {
    expect(shortCity('Iligan City')).toBe('Iligan')
    expect(bubbleWidth('Iligan', 4)).toBeGreaterThan(60)
  })
})

describe('mapCity (07 §3.1)', () => {
  const counts = [
    { id: 1, name: 'Cagayan de Oro City', n: 3 },
    { id: 2, name: 'Iligan City', n: 3 },
    { id: 3, name: 'Bukidnon', n: 1 },
  ]
  it('the selected listing’s city wins, then the remembered one', () => {
    expect(mapCity({ selected: 3, remembered: 2, counts, fallback: 1 })).toBe(3)
    expect(mapCity({ selected: null, remembered: 2, counts, fallback: 1 })).toBe(2)
  })
  it('else the most pinned listings, ties by name, else the fallback', () => {
    expect(mapCity({ selected: null, remembered: null, counts, fallback: 9 })).toBe(1)
    expect(mapCity({ selected: null, remembered: null, counts: [], fallback: 9 })).toBe(9)
  })
})
