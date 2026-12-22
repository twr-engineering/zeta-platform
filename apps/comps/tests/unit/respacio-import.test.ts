import { describe, expect, it } from 'vitest'

import { fromCsv, toCsv } from '@/lib/respacio/csv'
import { SYNC_KEYS, blockLot, mapListing, typeNameOf, type SyncValues } from '@/lib/respacio/map'
import { mergeListing } from '@/lib/respacio/merge'

const crm = (v: Record<string, unknown>, view: Record<string, unknown> = {}, list: Record<string, unknown> = {}) =>
  mapListing({ list, view: { ...view, property_details: [{ reference_no: 'ZTP1', currency_code: 'PHP', property_for: 'Sale', property_sub_name: 'House', latitude: '8.45', longitude: '124.62', ...v }] } })

describe('Respacio listing to Comps input', () => {
  it('takes the peso price, never the euro conversion', () => {
    expect(crm({ price: '582', default_price: '40000' }).values.price).toBe(40000)
    expect(crm({ price: '582', default_price: '' }).values.price).toBeNull()
    expect(crm({ price: '582', default_price: '600', currency_code: 'EUR' }).values.price).toBeNull()
  })
  it('puts sizes where the property type needs them', () => {
    expect(crm({ plot_size: '200', built_size: '180' }).values).toMatchObject({ area: 180, lotArea: 200 })
    expect(crm({ property_sub_name: 'Residential Land', plot_size: '200', built_size: '0' }).values).toMatchObject({ area: 200, lotArea: null })
    expect(crm({ property_sub_name: 'Condominium', plot_size: '', built_size: '28' }).values).toMatchObject({ area: 28, lotArea: null })
  })
  it('keeps sizes labelled sqft as they are, and says so', () => {
    const m = crm({ built_size: '244' }, {}, { area_unit: 'sqft' })
    expect(m.values.area).toBe(244)
    expect(m.notes.join()).toContain('Labelled sqft')
  })
  it('leaves out the default pin and pins outside the Philippines', () => {
    expect(crm({ latitude: '8.48220', longitude: '124.64720' }).values.pin).toBeNull()
    expect(crm({ latitude: '0', longitude: '0' }).values.pin).toBeNull()
    expect(crm({}).values.pin).toBe('8.45, 124.62')
  })
  it('reads a block and lot only when the text names exactly one', () => {
    expect(blockLot('House at Block 12, Lot 3')).toBe('Blk 12 Lot 3')
    expect(blockLot('Blk. 7 Lot 12A for sale')).toBe('Blk 7 Lot 12A')
    expect(blockLot('Blk 1 Lot 2 and Blk 1 Lot 3')).toBeNull()
    expect(blockLot('Lot: 306 sqm')).toBeNull()
    expect(blockLot('Block 5 Lot 300 sqm')).toBeNull()
  })
  it('shortens a long title and keeps the whole of it in the description', () => {
    const long = `${'Spacious family house '.repeat(5)}near the golf course`
    const m = crm({ property_title: long, description: 'Details' })
    expect(m.values.title!.toString().length).toBeLessThanOrEqual(80)
    expect(m.values.description).toBe(`${long}\n\nDetails`)
  })
  it('maps types, and admits when there is none', () => {
    expect(typeNameOf('House', 'Town House')).toBe('Townhouse')
    expect(typeNameOf('Commercial', 'Commercial Lot')).toBe('Commercial lot')
    expect(typeNameOf('Industrial', 'Land')).toBe('Industrial lot')
    expect(typeNameOf('', '')).toBeNull()
  })
})

describe('repeat import, field by field', () => {
  const blank = Object.fromEntries(SYNC_KEYS.map((k) => [k, null])) as SyncValues
  const v = (price: number | null, title: string | null = 'A') => ({ ...blank, price, title })
  const base = { source: v(100), saved: v(100) }
  it('changes nothing when nothing changed', () => {
    expect(mergeListing(base, v(100), v(100))).toEqual({ changes: {}, keep: [], agreed: [], conflicts: [] })
  })
  it('takes a change made only in Respacio', () => expect(mergeListing(base, v(90), v(100)).changes).toEqual({ price: 90 }))
  it('keeps an edit made only in Comps', () => expect(mergeListing(base, v(100), v(95))).toMatchObject({ changes: {}, conflicts: [] }))
  it('reports a conflict when both changed, and still updates the other fields', () => {
    const m = mergeListing(base, v(90, 'B'), v(95))
    expect(m.conflicts).toEqual([{ field: 'price', comps: 95, respacio: 90 }])
    expect(m.changes).toEqual({ title: 'B' })
  })
  it('sees no conflict when both made the same change', () => expect(mergeListing(base, v(90), v(90))).toMatchObject({ agreed: ['price'], conflicts: [] }))
  it('does not refill a value the first import left empty', () => {
    expect(mergeListing({ source: v(5), saved: v(null) }, v(5), v(null))).toMatchObject({ changes: {}, conflicts: [] })
  })
  it('follows a decision only while both values are the ones that were seen', () => {
    const d = { field: 'price' as const, comps: '95', respacio: '90' }
    expect(mergeListing(base, v(90), v(95), [{ ...d, use: 'respacio' }]).changes).toEqual({ price: 90 })
    expect(mergeListing(base, v(90), v(95), [{ ...d, use: 'comps' }]).keep).toEqual(['price'])
    expect(mergeListing(base, v(80), v(95), [{ ...d, use: 'respacio' }]).conflicts).toHaveLength(1)
  })
})

it('CSV survives commas, quotes and line breaks', () => {
  const rows = [{ a: 'x, "y"', b: 'one\ntwo' }, { a: '', b: 'z' }]
  expect(fromCsv(toCsv(['a', 'b'], rows))).toEqual(rows)
})

it('CSV text that looks like a formula is guarded in the file and unchanged when read back', () => {
  const rows = [{ a: '=HYPERLINK("http://x.test")', b: '-5' }, { a: '\t=1', b: '@name' }]
  const file = toCsv(['a', 'b'], rows)
  expect(file).toContain('"\t=HYPERLINK(')
  expect(file).toContain(',\t-5')
  expect(fromCsv(file)).toEqual(rows)
  expect(toCsv(['n'], [{ n: -5 }])).toContain('\r\n-5\r\n')
})
