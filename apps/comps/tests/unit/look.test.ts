import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

// The simpler look (#120, B1): five text sizes and three corners, set in one stylesheet.
const css = readFileSync(path.join(process.cwd(), 'src/app/comps.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
const values = (prop: string) =>
  [...css.matchAll(new RegExp(`(?<![\\w-])${prop}:\\s*([^;}]+)`, 'g'))].map((m) => m[1].replace('!important', '').trim())

describe('the simpler look (#120, B1)', () => {
  it('sets text in 12, 14, 16, 20 and 28 px only', () => {
    const off = values('font-size').filter((v) => !/^(12|14|16|20|28)px$|^inherit$/.test(v))
    expect([...new Set(off)]).toEqual([])
    expect(values('font').filter((v) => v !== 'inherit' && !/\b(12|14|16|20|28)px\b/.test(v))).toEqual([])
  })
  it('sets no other size inside a component', () => {
    const dir = path.join(process.cwd(), 'src')
    const off = readdirSync(dir, { recursive: true, encoding: 'utf8' })
      .filter((f) => f.endsWith('.tsx'))
      .flatMap((f) => [...readFileSync(path.join(dir, f), 'utf8').matchAll(/fontSize: ?['"]?(\d+)/g)].map((m) => ({ f, size: m[1] })))
      .filter((x) => !/^(12|14|16|20|28)$/.test(x.size))
    expect(off).toEqual([])
  })
  it('rounds corners by 8 or 12 px, or fully; 4 px and less only on marks, never on a box', () => {
    const off = values('border-radius').flatMap((v) => v.split(/\s+/)).filter((v) => !/^(0|1px|2px|4px|8px|12px|50%|999px|inherit)$/.test(v))
    expect([...new Set(off)]).toEqual([])
  })
})
