'use client'

import { useRouter } from 'next/navigation'
import { useEffect, useRef, type KeyboardEvent } from 'react'

import { LoadErrorText } from '@/components/LoadState'
import { PageHead } from '@/components/PageHead'
import { useToast } from '@/components/Toast'
import { L_TABS, type LTab } from '@/lib/listings/view'
import { useData } from '@/lib/store'

import { ListingBar } from './ListingBar'
import { ListingList } from './ListingList'
import { ListingPanel } from './ListingPanel'
import { useShownListings } from './useListingRows'

export const LISTINGS_FAILED = 'The listings could not be loaded. Check your connection and try again.'

/**
 * Listings (v2 06a): page head, the status tabs with their counts, the filter bar, the cards and
 * the side panel. The map column arrives in L6b.
 */
export function ListingsScreen() {
  const status = useData((s) => s.status)
  const listings = useData((s) => s.listings)
  const router = useRouter()
  const toast = useToast()
  const search = useRef<HTMLInputElement>(null)

  // `/listings?open={id}` (06a §7): clear the bar so the listing is in the list, then open it.
  useEffect(() => {
    if (status !== 'ready') return
    const open = new URLSearchParams(window.location.search).get('open')
    if (open === null) return
    router.replace('/listings')
    const id = Number(open)
    const l = listings.find((x) => x.id === id)
    if (!l) return toast('That listing was deleted by someone else.')
    const s = useData.getState()
    s.clearListingFilters()
    s.setLst({ tab: l.status === 'Draft' ? 'drafts' : l.status === 'Closed' ? 'closed' : l.status === 'Off' ? 'off' : l.status === 'Reserved' ? 'reserved' : 'active' })
    s.setSelListing(id)
  }, [status, listings, router, toast])

  // "/" anywhere on Listings, not in a field and with no dialog open, goes to the search box.
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey || document.querySelector('dialog[open]')) return
      const t = e.target as HTMLElement | null
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return
      e.preventDefault()
      search.current?.focus()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])

  return (
    <>
      <PageHead
        title="Listings"
        sub="Resale and rental listings in every city Zeta sells in. A resale listing marked sold in a comps city adds its closed deal automatically."
        style={{ paddingTop: 8 }}
      />
      {status === 'error' ? (
        <LoadErrorText text={LISTINGS_FAILED} />
      ) : status === 'loading' ? (
        <Skeleton />
      ) : (
        <>
          <StatusTabs />
          <ListingBar searchRef={search} />
          <div className="lbody">
            <ListingList />
          </div>
          <ListingPanel />
        </>
      )}
    </>
  )
}

function Skeleton() {
  return (
    <div aria-hidden="true">
      <div className="ltoprow">
        {L_TABS.map((t) => (
          <span key={t.k} className="skel skpill" />
        ))}
      </div>
      <div className="skel skbar" />
      <div className="lgrid lbody">
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <div key={i} className="skel skcard" />
        ))}
      </div>
    </div>
  )
}

/** The status tabs (06a §1 item 1): counts after the labels; arrows move and wrap, one Tab stop. */
function StatusTabs() {
  const tab = useData((s) => s.lst.tab)
  const setLst = useData((s) => s.setLst)
  const { counts } = useShownListings()
  const pick = (k: LTab) => setLst({ tab: k, showAll: false })
  const onKey = (e: KeyboardEvent) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
    e.preventDefault()
    const i = L_TABS.findIndex((t) => t.k === tab)
    const next = L_TABS[(i + (e.key === 'ArrowRight' ? 1 : -1) + L_TABS.length) % L_TABS.length].k
    pick(next)
    document.getElementById(`ltab-${next}`)?.focus()
  }
  return (
    <div className="ltoprow" role="tablist" aria-label="Listing status" onKeyDown={onKey}>
      {L_TABS.map((t) => (
        <button
          key={t.k}
          type="button"
          role="tab"
          id={`ltab-${t.k}`}
          aria-selected={tab === t.k}
          aria-controls="lResults"
          tabIndex={tab === t.k ? 0 : -1}
          className={'ltab' + (tab === t.k ? ' on' : '')}
          onClick={() => pick(t.k)}
        >
          {t.label}
          <span className={'n' + (t.k === 'attention' && counts.attention > 0 ? ' red' : '')}>{counts[t.k]}</span>
        </button>
      ))}
    </div>
  )
}
