'use client'

import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'

import { FilterBar } from '@/components/filters/FilterBar'
import { MapHint } from '@/components/map/MapControls'
import { useToast } from '@/components/Toast'
import { warmSearch } from '@/lib/filters'
import { useCompsDeals, useData } from '@/lib/store'

import { DealList } from './DealList'
import { DealPanel } from './DealPanel'
import { DealsMap, MapLegend } from './DealsMap'

/** Closed deals (v2 06c §1): map column (filter bar, map, footer), the list column and the deal panel. */
export function DealsScreen() {
  const deals = useCompsDeals()
  const status = useData((s) => s.status)
  const router = useRouter()
  const toast = useToast()
  const [full, setFull] = useState(false)
  // Escape leaves full screen when no panel, pin card or dialog is open (v2 07 §1).
  useEffect(() => {
    if (!full) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return
      if (useData.getState().selDeal !== null || document.querySelector('dialog[open], #pinCard')) return
      setFull(false)
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [full])
  // `/deals?open={id}` (v2 06c §4): clear the bar's filters and the search so the deal is in the
  // list, then open its panel. The address goes back to /deals so a reload does not repeat it.
  useEffect(() => {
    if (status !== 'ready') return
    const open = new URLSearchParams(window.location.search).get('open')
    if (open === null) return
    router.replace('/deals')
    const id = Number(open)
    if (!deals.some((d) => d.id === id)) return toast('That deal is no longer saved.')
    const s = useData.getState()
    s.clearFilters()
    s.setQuery('')
    s.setSelDeal(id)
  }, [status, deals, router, toast])
  // Build the search text of every deal while the browser is idle, so the first keystroke does
  // not pay for 20,000 of them (NFR-002).
  useEffect(() => {
    const idle = typeof requestIdleCallback === 'function'
    const id = idle ? requestIdleCallback(() => warmSearch(deals)) : setTimeout(() => warmSearch(deals), 200)
    return () => (idle ? cancelIdleCallback(id as number) : clearTimeout(id as ReturnType<typeof setTimeout>))
  }, [deals])
  return (
    <div className="split">
      <div className={'mapcol' + (full ? ' full' : '')} id="mapcol">
        <FilterBar countSearch />
        <DealsMap full={full} onFull={() => setFull(!full)} />
        <div className="mapfoot">
          <MapLegend />
          <span className="hint" id="mapHint">
            Click an empty spot on the map to add a deal there.
          </span>
          <MapHint />
        </div>
      </div>
      <div className="listcol">
        <DealList />
      </div>
      <DealPanel />
    </div>
  )
}
