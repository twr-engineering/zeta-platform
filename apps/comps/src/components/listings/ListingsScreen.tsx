'use client'

import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState, type KeyboardEvent } from 'react'

import { Icon } from '@/components/Icon'

import { LoadErrorText } from '@/components/LoadState'
import { PageHead } from '@/components/PageHead'
import { useToast } from '@/components/Toast'
import { L_TABS, type LTab } from '@/lib/listings/view'
import { useData } from '@/lib/store'

import { ListingBar } from './ListingBar'
import { ListingList } from './ListingList'
import { ListingPanel } from './ListingPanel'
import { ListingsMap } from './ListingsMap'
import { useShownListings } from './useListingRows'
import { useNarrow } from './useNarrow'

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
        <Body search={search} />
      )}
    </>
  )
}

const VIEW_KEY = 'zetaComps.listingsView'
const readView = (): 'map' | 'list' => {
  try {
    return localStorage.getItem(VIEW_KEY) === 'list' ? 'list' : 'map'
  } catch {
    return 'map'
  }
}

/**
 * Map and list (06a §6): from 761 px the map button toggles "Map and list" and "List" (kept on this
 * device); at 760 px and under the list shows first and a floating button swaps list and map.
 */
function Body({ search }: { search: React.RefObject<HTMLInputElement | null> }) {
  const narrow = useNarrow()
  // Body mounts only after the bootstrap arrives (never on the server), so the device's choice can be read at once.
  const [view, setView] = useState<'map' | 'list'>(readView)
  const [phoneMap, setPhoneMap] = useState(false)
  const [full, setFull] = useState(false)
  const showMap = narrow ? phoneMap : view === 'map'
  const showList = narrow ? !phoneMap : true
  const toggle = () => {
    const v = view === 'map' ? 'list' : 'map'
    setView(v)
    try {
      localStorage.setItem(VIEW_KEY, v)
    } catch {
      // Blocked storage: the choice lasts until the page closes.
    }
  }
  // Escape leaves full screen when no panel, pop-up or dialog is open (07 §1).
  useEffect(() => {
    if (!full) return
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return
      if (useData.getState().selListing !== null || document.querySelector('dialog[open], #lpop')) return
      setFull(false)
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [full])
  const label = view === 'map' ? 'Hide map' : 'Show map'
  return (
    <>
      <StatusTabs />
      <ListingBar
        searchRef={search}
        right={
          !narrow && (
            <button type="button" className="lmapbtn" id="lMapToggle" aria-pressed={view === 'map'} aria-label={label} onClick={toggle}>
              <Icon name="map" />
              <span className="t">{label}</span>
            </button>
          )
        }
      />
      <div className={'lbody' + (showMap && showList ? ' withmap' : '') + (narrow ? ' narrow' : '')}>
        {showMap && (
          <div className={'lmapcol' + (full ? ' full' : '')}>
            <ListingsMap full={full} onFull={() => setFull(!full)} alone={narrow} />
          </div>
        )}
        {showList && <ListingList />}
      </div>
      {narrow && !full && (
        <button
          type="button"
          className="btn primary lfloat"
          id="lFloat"
          onClick={() => {
            setPhoneMap(!phoneMap)
            window.scrollTo({ top: 0 })
          }}
        >
          {phoneMap ? 'Show list' : 'Show map'}
        </button>
      )}
      <ListingPanel />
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
