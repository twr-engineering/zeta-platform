'use client'

import { useMemo } from 'react'
import { create } from 'zustand'

import type { BootstrapJSON, CityJSON, DealJSON, LocationJSON, TypeJSON } from './data'
import { DEFAULT_BAR, keepFitting, typeInfoOf, type BarState, type Fx, type SortDir, type SortKey } from './filters'
import type { TrendBy } from './rates'
import { DEFAULT_CMA_SETTINGS, type CmaSettings } from './cma'
import type { Furn } from './deals'
import { photoPeriod } from './files'
import { compsPool } from './pool'
import type { ListingJSON } from './data-listings'
import type { SyncJSON } from './data-sync'
import { DEFAULT_LBAR, type LBar, type LSort, type LTab } from './listings/view'

/**
 * The one client store for the browser tab (app PRD §5.1). M2 holds the bootstrap data
 * (§5.3, §14.5), plus (M3) the add-form draft, the last main screen and the leave guard;
 * later milestones add filters and selections here. A full reload
 * starts it again from defaults, as in the reference build.
 */
export type LoadStatus = 'loading' | 'error' | 'ready'

type DataState = {
  status: LoadStatus
  user: BootstrapJSON['user'] | null
  people: BootstrapJSON['people']
  /** Listings (v2 part 03 §3); the screens arrive in L6. */
  listings: BootstrapJSON['listings']
  /** The Manila day from the server; rules never read the device date (API-020). */
  today: string
  /** Where the next `GET /api/sync` starts (v2 part 03 §3). */
  cursor: string
  /**
   * The period (`photoPeriod`, server time) the photo links on screen were signed in. When it moves
   * on, whatever shows photos asks for new links while the old ones still have 6 hours left.
   */
  photosFrom: number
  /** Rows changed by others since the cursor (every 30 s, on focus, back online, at Manila midnight). */
  sync: () => Promise<void>
  /** Cities in forms, used for comps or holding a place, each with its barangays (v2 part 03 §3). */
  cities: CityJSON[]
  locations: LocationJSON[]
  types: TypeJSON[]
  deals: DealJSON[]
  /** First load, and "Try again": shows skeletons, then the data or the failure banner. */
  load: () => Promise<void>
  /** After a write (§14.5): refetch quietly, keeping what is shown until the answer comes. */
  refresh: () => Promise<void>
  /** After a deal write (§14.5): put the answer in the store, no full reload. Deal counts follow. */
  upsertDeal: (deal: DealJSON) => void
  /**
   * After a Settings write: the saved row goes into the store at once (its new version too), so a
   * dialog reopened before the full reload finishes is never stale (v2 M9 pass).
   */
  applySettingsRow: (data: unknown) => void
  removeDeal: (id: number) => void

  /** The last main screen visited (§5.1): the "go back" target of Add, Edit and Settings. */
  lastView: MainView
  setLastView: (v: MainView) => void
  /** The open deal on Closed deals (§5.1); set after an edit is saved or a delete is undone. */
  selDeal: number | null
  setSelDeal: (id: number | null) => void
  /** The new-deal draft, kept while the user visits other screens (§5.1, §7.4.8). */
  draft: DealDraft | null
  setDraft: (d: DealDraft | null) => void
  /**
   * Set while a screen has work that needs a question before leaving (an edit with changes,
   * §7.4.8). Navigation in the frame calls it with the move to make; it asks, then moves or stays.
   */
  leaveGuard: LeaveGuard | null
  setLeaveGuard: (g: LeaveGuard | null) => void

  /** One filter bar and Filters sheet for Closed deals and Market rates (§5.1, §6.3). */
  bar: BarState
  /** Location or period: also resets "show all" and the open deal. Type: also clears the sheet. */
  setBarField: (k: 'fLoc' | 'fType' | 'fPeriod', v: string) => void
  setFx: (fx: Fx) => void
  /** The sheet's "Reset": every sheet filter off, a carried Size choice too. */
  resetFx: () => void
  /** Market rates' "See the {n} deals" (§7.2.3): that row's place and type, same period and sheet, no search. */
  seeDeals: (locKey: string, typeKey: string) => void
  /** Market rates (§5.1): the selected row, "show rows with fewer than 5", the trend grouping. */
  selectedKey: string | null
  setSelectedKey: (k: string | null) => void
  showLow: boolean
  setShowLow: (v: boolean) => void
  trendBy: TrendBy
  setTrendBy: (v: TrendBy) => void
  /** "Clear filters": the three selects to defaults and every sheet filter off; the search stays. */
  clearFilters: () => void
  /** "Show them": Any location, Any type, Any time, no sheet filters; the search stays (§7.1.3). */
  widenFilters: () => void
  /** Closed deals search text as typed (debounced); trimmed when used (§7.1.3). */
  query: string
  setQuery: (q: string) => void
  sort: { key: SortKey; dir: SortDir }
  setSort: (key: SortKey, dir: SortDir) => void
  showAll: boolean
  setShowAll: (v: boolean) => void
  /** The deal hovered on the map or in the list: the other side shows it too (§9.2.1). */
  hovDeal: number | null
  setHovDeal: (id: number | null) => void
  /** The CMA subject as typed and its search settings, kept across screens (§5.1). */
  cma: CmaForm | null
  setCma: (f: CmaForm | null) => void
  cmaSettings: CmaSettings
  setCmaSettings: (s: CmaSettings) => void

  /** Listings (v2 06a): the bar, the search as typed, the tab, the sort, "Show all", the open listing. */
  lst: ListingsView
  setLst: (patch: Partial<ListingsView>) => void
  /** The bar's type: also drops the sheet filters that no longer fit (04 §14). */
  setLType: (type: string) => void
  /** "Sale and rent": a new mode clears the price (04 §2.8). */
  setLMode: (mode: LBar['mode']) => void
  /** "Clear" and "Clear filters": search, mode, price, type and sheet filters off. */
  clearListingFilters: () => void
  selListing: number | null
  setSelListing: (id: number | null) => void
  /** The listing hovered on the map or in the cards: the other side shows it too (06a §5). */
  hovListing: number | null
  setHovListing: (id: number | null) => void
  /** After a listing write: the answer replaces the row (no full reload). */
  upsertListing: (l: ListingJSON) => void
  removeListing: (id: number) => void
}

export type ListingsView = {
  bar: LBar
  query: string
  tab: LTab
  sort: LSort
  showAll: boolean
  /** The last city zoomed into on the map (07 §3.1); cleared by a new search. */
  mapCity: number | null
  /** The listings of a clicked map group: the list narrows to them (06a §5.1, MAP-021). */
  mapGroup: number[] | null
}
const DEFAULT_LST: ListingsView = { bar: DEFAULT_LBAR, query: '', tab: 'active', sort: 'newest', showAll: false, mapCity: null, mapGroup: null }

/** A change of filters, tab or search clears a clicked group; a new search also forgets the map city (06a §2). */
function nextLst(cur: ListingsView, patch: Partial<ListingsView>): ListingsView {
  const out = { ...cur, ...patch }
  const filters = ('bar' in patch && patch.bar !== cur.bar) || ('tab' in patch && patch.tab !== cur.tab) || ('query' in patch && patch.query !== cur.query)
  if (filters && !('mapGroup' in patch)) out.mapGroup = null
  if ('query' in patch && patch.query !== cur.query && !('mapCity' in patch)) out.mapCity = null
  return out
}

/** The CMA property card as typed (§7.3.2). Place and type are `id:N`; sizes and numbers as typed. */
export type CmaForm = {
  loc: string
  type: string
  area: string
  lotArea: string
  frontage: string
  corner: boolean
  ridge: boolean
  terrain: '' | 'Flat' | 'Sloped' | 'Irregular'
  beds: string
  baths: string
  parking: string
  parkIncl: '' | 'Included' | 'Separate'
  cond: '' | 'Brand new' | 'Good' | 'Needs repair'
  year: string
  floor: string
  furn: '' | Furn
  asking: string
  /** The pin field as typed; lat/lng are the subject's applied point. */
  pin: string
  lat: number
  lng: number
  moreOpen: boolean
  searchOpen: boolean
  /** The place / type was shown when last seen: becoming hidden then moves the subject (§7.3.5). */
  locShown: boolean
  typeShown: boolean
}

export type MainView = '/deals' | '/market-rates' | '/cma'
export const MAIN_VIEWS: readonly MainView[] = ['/deals', '/market-rates', '/cma']
export type LeaveGuard = (go: () => void) => void

/** The add form's values as typed (§7.4). Select values: place/type ids as strings, '' or '__legacy'. */
export type DealDraft = {
  pin: string
  loc: string
  /** The user picked the location by hand (or it was set for them): no more suggestions. */
  locManual: boolean
  hint: string
  hintWarn: boolean
  type: string
  details: string
  area: string
  lotArea: string
  frontage: string
  price: string
  date: string
  beds: string
  corner: boolean
  ridge: boolean
  terrain: string
  cond: string
  year: string
  storeys: string
  floor: string
  furn: string
  baths: string
  parking: string
  parkIncl: string
  asking: string
  fin: string
  dom: string
  codeOrLink: string
  note: string
  moreOpen: boolean
}

/** A blank add form. */
export const emptyDraft = (): DealDraft => ({
  pin: '', loc: '', locManual: false, hint: '', hintWarn: false, type: '', details: '', area: '', lotArea: '', frontage: '', price: '', date: '',
  beds: '', corner: false, ridge: false, terrain: '', cond: '', year: '', storeys: '', floor: '', furn: '', baths: '', parking: '', parkIncl: '',
  asking: '', fin: '', dom: '', codeOrLink: '', note: '', moreOpen: false,
})

/** Deal counts per place and type follow the live deals. */
function withCounts(locations: LocationJSON[], types: TypeJSON[], deals: DealJSON[]) {
  const byLoc = new Map<number, number>()
  const byType = new Map<number, number>()
  for (const d of deals) {
    if (d.location.id !== null) byLoc.set(d.location.id, (byLoc.get(d.location.id) ?? 0) + 1)
    if (d.type.id !== null) byType.set(d.type.id, (byType.get(d.type.id) ?? 0) + 1)
  }
  return {
    deals,
    locations: locations.map((l) => ({ ...l, dealCount: byLoc.get(l.id) ?? 0 })),
    types: types.map((t) => ({ ...t, dealCount: byType.get(t.id) ?? 0 })),
  }
}

/** Newest first, as the bootstrap sends them. */
const byDate = (a: DealJSON, b: DealJSON) => (a.date === b.date ? (a.createdAt < b.createdAt ? 1 : -1) : a.date < b.date ? 1 : -1)

/** Session ended: go to login and come back here afterwards (AUTH-001). */
export function toLogin() {
  const next = window.location.pathname + window.location.search
  // A full navigation on purpose: logging in again starts a fresh store.
  // eslint-disable-next-line @next/next/no-location-assign-relative-destination
  window.location.assign(`/login?next=${encodeURIComponent(next)}`)
}

let syncing = false

async function fetchBootstrap(): Promise<BootstrapJSON & { photosFrom: number }> {
  const res = await fetch('/api/bootstrap', { cache: 'no-store', credentials: 'same-origin' })
  if (res.status === 401) {
    toLogin()
    throw new Error('unauthenticated')
  }
  if (!res.ok) throw new Error(`bootstrap ${res.status}`)
  const data = (await res.json()) as BootstrapJSON
  return { ...data, photosFrom: photoPeriod(Date.parse(data.cursor)) }
}

export const useData = create<DataState>()((set, get) => ({
  status: 'loading',
  user: null,
  people: [],
  listings: [],
  today: '',
  cursor: '',
  photosFrom: 0,
  sync: async () => {
    const st = get()
    if (st.status !== 'ready' || !st.cursor || syncing) return
    syncing = true
    try {
      const res = await fetch(`/api/sync?since=${encodeURIComponent(st.cursor)}`, { cache: 'no-store', credentials: 'same-origin' })
      if (res.status === 401) return toLogin()
      if (!res.ok) return
      const d = (await res.json()) as SyncJSON
      if (d.settingsChanged) return void (await get().refresh())
      const cur = get()
      const goneDeals = new Set(d.deletedDealIds)
      const newDeals = new Map(d.deals.map((x) => [x.id, x]))
      const deals = [...cur.deals.filter((x) => !goneDeals.has(x.id) && !newDeals.has(x.id)), ...d.deals.filter((x) => !goneDeals.has(x.id))].sort(byDate)
      const goneL = new Set(d.deletedListingIds)
      const newL = new Map(d.listings.map((x) => [x.id, x]))
      const listings = [
        ...d.listings.filter((x) => !goneL.has(x.id) && !cur.listings.some((y) => y.id === x.id)),
        ...cur.listings.filter((x) => !goneL.has(x.id)).map((x) => newL.get(x.id) ?? x),
      ]
      const dealsChanged = d.deals.length > 0 || d.deletedDealIds.some((id) => cur.deals.some((x) => x.id === id))
      set({
        ...(dealsChanged ? withCounts(cur.locations, cur.types, deals) : {}),
        ...(d.listings.length || d.deletedListingIds.length ? { listings } : {}),
        today: d.today,
        cursor: d.cursor,
      })
      // New cover links before the old ones run out (a tab left open). Only the links are taken from
      // the answer, so a save made meanwhile stays. If it fails, the next tick tries again.
      if (photoPeriod(Date.parse(d.cursor)) <= get().photosFrom) return
      const fresh = await fetchBootstrap()
      const covers = new Map(fresh.listings.map((l) => [l.id, l.coverPhoto]))
      set((s) => ({
        photosFrom: fresh.photosFrom,
        listings: s.listings.map((l) => {
          const c = covers.get(l.id)
          return c && c.id === l.coverPhoto?.id ? { ...l, coverPhoto: c } : l
        }),
      }))
    } catch {
      // Offline or a blip: the next tick tries again.
    } finally {
      syncing = false
    }
  },
  cities: [],
  locations: [],
  types: [],
  deals: [],
  load: async () => {
    set({ status: 'loading' })
    try {
      set({ ...(await fetchBootstrap()), status: 'ready' })
    } catch {
      set({ status: 'error' })
    }
  },
  refresh: async () => {
    try {
      set({ ...(await fetchBootstrap()), status: 'ready' })
    } catch {
      if (get().status !== 'ready') set({ status: 'error' })
    }
  },
  upsertDeal: (deal) => {
    const { locations, types, deals } = get()
    set(withCounts(locations, types, [...deals.filter((d) => d.id !== deal.id), deal].sort(byDate)))
  },
  applySettingsRow: (data) => {
    const d = (data ?? {}) as { location?: LocationJSON; type?: TypeJSON; city?: CityJSON }
    const put = <T extends { id: number }>(list: T[], row: T | undefined): T[] =>
      !row ? list : list.some((x) => x.id === row.id) ? list.map((x) => (x.id === row.id ? { ...x, ...row } : x)) : [...list, row]
    set((st) => ({ locations: put(st.locations, d.location), types: put(st.types, d.type), cities: put(st.cities, d.city) }))
  },
  removeDeal: (id) => {
    const { locations, types, deals } = get()
    set(withCounts(locations, types, deals.filter((d) => d.id !== id)))
  },
  lastView: '/deals',
  setLastView: (lastView) => set({ lastView }),
  selDeal: null,
  setSelDeal: (selDeal) => set({ selDeal }),
  draft: null,
  setDraft: (draft) => set({ draft }),
  leaveGuard: null,
  setLeaveGuard: (leaveGuard) => set({ leaveGuard }),
  bar: DEFAULT_BAR,
  // A new type keeps the sheet choices that still fit it (v2 04 §14).
  setBarField: (k, v) =>
    set((st) => ({ bar: { ...st.bar, [k]: v, ...(k === 'fType' ? { fx: keepFitting(st.bar.fx, typeInfoOf(v, st.types)) } : {}) }, showAll: false, selDeal: null })),
  setFx: (fx) => set((st) => ({ bar: { ...st.bar, fx }, showAll: false, selDeal: null })),
  clearFilters: () => set({ bar: DEFAULT_BAR, showAll: false, selDeal: null }),
  widenFilters: () => set({ bar: { fLoc: '', fType: '', fPeriod: '9999', fx: {} }, showAll: false, selDeal: null }),
  resetFx: () => set((st) => ({ bar: { ...st.bar, fx: {} }, showAll: false, selDeal: null })),
  seeDeals: (locKey, typeKey) =>
    set((st) => ({
      bar: { ...st.bar, fLoc: locKey, fType: typeKey, fx: keepFitting(st.bar.fx, typeInfoOf(typeKey, st.types)) },
      query: '',
      showAll: false,
      selDeal: null,
    })),
  selectedKey: null,
  setSelectedKey: (selectedKey) => set({ selectedKey }),
  showLow: false,
  setShowLow: (showLow) => set({ showLow }),
  trendBy: 'q',
  setTrendBy: (trendBy) => set({ trendBy }),
  query: '',
  setQuery: (query) => set({ query, showAll: false, selDeal: null }),
  sort: { key: 'date', dir: 'desc' },
  setSort: (key, dir) => set({ sort: { key, dir } }),
  showAll: false,
  setShowAll: (showAll) => set({ showAll }),
  hovDeal: null,
  setHovDeal: (hovDeal) => set({ hovDeal }),
  cma: null,
  setCma: (cma) => set({ cma }),
  cmaSettings: DEFAULT_CMA_SETTINGS,
  setCmaSettings: (cmaSettings) => set({ cmaSettings }),
  lst: DEFAULT_LST,
  setLst: (patch) => set((st) => ({ lst: nextLst(st.lst, patch) })),
  setLType: (type) =>
    set((st) => ({ lst: nextLst(st.lst, { showAll: false, bar: { ...st.lst.bar, type, fx: keepFitting(st.lst.bar.fx, typeInfoOf(type, st.types)) } }) })),
  setLMode: (mode) => set((st) => ({ lst: nextLst(st.lst, { showAll: false, bar: { ...st.lst.bar, mode, lo: null, hi: null } }) })),
  clearListingFilters: () => set((st) => ({ lst: { ...st.lst, bar: DEFAULT_LBAR, query: '', showAll: false, mapCity: null, mapGroup: null } })),
  hovListing: null,
  setHovListing: (hovListing) => set({ hovListing }),
  selListing: null,
  setSelListing: (selListing) => set({ selListing }),
  upsertListing: (l) => set((st) => ({ listings: st.listings.some((x) => x.id === l.id) ? st.listings.map((x) => (x.id === l.id ? l : x)) : [l, ...st.listings] })),
  removeListing: (id) => set((st) => ({ listings: st.listings.filter((x) => x.id !== id) })),
}))

/** Only text fields count as unsaved work in a new draft (§7.4.8): the type select always has a value. */
export const DRAFT_TEXT_KEYS = ['pin', 'details', 'area', 'lotArea', 'frontage', 'price', 'date', 'asking', 'dom', 'codeOrLink', 'note', 'year', 'floor'] as const
export const draftHasText = (d: DealDraft | null) => !!d && DRAFT_TEXT_KEYS.some((k) => d[k].trim() !== '')

export type ApiResult<T> = { ok: true; status: number; data: T } | { ok: false; status: number; code: string; message?: string; field?: string; body?: unknown }

/** JSON call to the Comps API. 401 sends the user to login; network errors come back as status 0. */
export async function api<T>(path: string, method: string, body?: unknown): Promise<ApiResult<T>> {
  let res: Response
  try {
    res = await fetch(path, {
      method,
      credentials: 'same-origin',
      headers: body === undefined ? undefined : { 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch {
    return { ok: false, status: 0, code: 'network' }
  }
  if (res.status === 401) toLogin()
  const json = res.status === 204 ? null : await res.json().catch(() => null)
  if (res.ok) return { ok: true, status: res.status, data: json as T }
  const err = (json as { error?: { code?: string; message?: string; field?: string } } | null)?.error
  return { ok: false, status: res.status, code: err?.code ?? 'server', message: err?.message, field: err?.field, body: json }
}

/** No answer, or the server's own trouble: worth asking again. */
export const passing = (r: { ok: boolean; status: number }) => !r.ok && (r.status === 0 || r.status === 429 || r.status >= 500)

/** Runs `go` now and again every 30 s until it answers true. Returns how to stop. */
export function keepTrying(go: () => Promise<boolean>): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined
  let stopped = false
  const run = async () => {
    // An answer cut off half way throws: that counts as not done.
    const done = await go().catch(() => false)
    if (!done && !stopped) timer = setTimeout(run, 30_000)
  }
  void run()
  return () => {
    stopped = true
    clearTimeout(timer)
  }
}

/** Deals in cities used for comps (lib/pool): what Closed deals, Market rates and the CMA count. */
export function useCompsDeals(): DealJSON[] {
  const deals = useData((s) => s.deals)
  const locations = useData((s) => s.locations)
  const cities = useData((s) => s.cities)
  return compsPool(deals, locations, cities).out
}

/** Places in cities used for comps (hidden ones too). */
export function useCompsPlaces(): LocationJSON[] {
  const locations = useData((s) => s.locations)
  const cities = useData((s) => s.cities)
  const deals = useData((s) => s.deals)
  const { places } = compsPool(deals, locations, cities)
  return useMemo(() => locations.filter((l) => places.has(l.id)), [locations, places])
}
