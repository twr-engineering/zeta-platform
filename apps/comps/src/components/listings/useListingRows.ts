'use client'

import type { CityJSON, LocationJSON, TypeJSON } from '@/lib/data'
import type { ListingJSON } from '@/lib/data-listings'
import { buildRows, inTab, passesBar, sortRows, tabCounts, type LBar, type LRow, type LSort, type LTab } from '@/lib/listings/view'
import { useData } from '@/lib/store'

/**
 * One cached set of listing rows for every part of the screen (cards, tabs, panel, sheet), rebuilt
 * only when the listings, Settings or the day change (the same pattern as `shownDeals`).
 */
let rowsCache: { key: unknown[]; rows: LRow[] } | null = null
const same = (a: unknown[], b: unknown[]) => a.every((k, i) => k === b[i])

export function listingRows(listings: ListingJSON[], types: TypeJSON[], locations: LocationJSON[], cities: CityJSON[], today: string): LRow[] {
  const key = [listings, types, locations, cities, today]
  if (!rowsCache || !same(rowsCache.key, key)) rowsCache = { key, rows: buildRows(listings, { types, locations, cities, today }) }
  return rowsCache.rows
}

export function useListingRows(): LRow[] {
  const listings = useData((s) => s.listings)
  const types = useData((s) => s.types)
  const locations = useData((s) => s.locations)
  const cities = useData((s) => s.cities)
  const today = useData((s) => s.today)
  return listingRows(listings, types, locations, cities, today)
}

/**
 * `list`: what the cards show (a clicked map group narrows it); `all`: the list without the group,
 * which the map draws; `inTabNoPrice`: the tab's rows without the price filter (the histogram).
 */
export type Shown = { counts: Record<LTab, number>; list: LRow[]; all: LRow[]; inTabNoPrice: LRow[] }

let shownCache: { key: unknown[]; out: Shown } | null = null

export function shownListings(rows: LRow[], types: TypeJSON[], bar: LBar, query: string, tab: LTab, sort: LSort, group: number[] | null = null): Shown {
  const q = query.trim()
  const key = [rows, types, bar, q, tab, sort, group]
  if (!shownCache || !same(shownCache.key, key)) {
    const counts = tabCounts(rows, bar, types, q)
    const inTabRows = rows.filter((r) => inTab(r, tab))
    const all = sortRows(inTabRows.filter((r) => passesBar(r, bar, types, q)), sort)
    const ids = group ? new Set(group) : null
    const list = ids ? all.filter((r) => ids.has(r.l.id)) : all
    const inTabNoPrice = inTabRows.filter((r) => passesBar(r, bar, types, q, { price: false }))
    shownCache = { key, out: { counts, list, all, inTabNoPrice } }
  }
  return shownCache.out
}

/** The rows the list shows (bar, search, tab, sort), the tab counts, and the tab's rows without the price filter (the histogram). */
export function useShownListings(): Shown {
  const rows = useListingRows()
  const types = useData((s) => s.types)
  const lst = useData((s) => s.lst)
  return shownListings(rows, types, lst.bar, lst.query, lst.tab, lst.sort, lst.mapGroup)
}
