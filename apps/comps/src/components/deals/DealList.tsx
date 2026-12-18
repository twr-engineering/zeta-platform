'use client'

import Link from 'next/link'
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'

import { Icon } from '@/components/Icon'
import { LoadError } from '@/components/LoadState'
import { InfoButton } from '@/components/Tips'
import type { DealJSON } from '@/lib/data'
import { LIMIT, SORT_OPTS, confidence, isSplit, searched, sortList, typeInfoOf, type SortDir, type SortKey } from '@/lib/filters'
import { fmtDate, fmtMonth, peso, sqm } from '@/lib/format'
import { median } from '@/lib/stats'
import { useCompsDeals, useData } from '@/lib/store'

import { shownDeals } from './useShownDeals'

/**
 * The Closed deals list column (app PRD §7.1.2–7.1.8): header with count, middle price and
 * sort; search with the "outside your filters" note; the deal table with sortable headers
 * and "Show all"; and the empty, loading and failure states. Details open in the side panel.
 */
export function DealList() {
  const status = useData((s) => s.status)
  const deals = useCompsDeals()
  const types = useData((s) => s.types)
  const bar = useData((s) => s.bar)
  const query = useData((s) => s.query)
  const sort = useData((s) => s.sort)
  const showAll = useData((s) => s.showAll)
  const selDeal = useData((s) => s.selDeal)
  const { setSort, setShowAll, setSelDeal, widenFilters, clearFilters } = useData.getState()

  const q = query.trim()
  const t = typeInfoOf(bar.fType, types)
  const split = isSplit(t, bar.fType)
  // Lot and floor sorts only exist in the split view; without it they become size (§7.1.2).
  const key: SortKey = !split && (sort.key === 'lot' || sort.key === 'floor') ? 'size' : sort.key
  useEffect(() => {
    if (key !== sort.key) setSort(key, sort.dir)
  }, [key, sort.key, sort.dir, setSort])

  // One cached result shared with the map and the sheet; sorting and the "outside your filters"
  // count are cached too (NFR-002: with 20,000 deals these are the costly parts).
  const { list } = shownDeals(deals, types, bar, query)
  const everywhere = useMemo(() => (q ? searched(deals, q).length : 0), [deals, q])
  const outside = everywhere - list.length
  const sorted = useMemo(() => sortList(list, key, sort.dir), [list, key, sort.dir])
  // The summary line: one pass and one sort per list change (NFR-002).
  const summary = useMemo(() => {
    const vals = list.map((d) => d.pp)
    return {
      oneType: new Set(list.map((d) => `${d.type.id}|${d.type.name}`)).size === 1,
      conf: confidence(vals),
      med: median(vals),
    }
  }, [list])
  let limit = showAll ? sorted.length : LIMIT
  if (selDeal !== null) {
    const ix = sorted.findIndex((d) => d.id === selDeal)
    if (ix >= limit) limit = ix + 1
  }

  if (status === 'error') return <LoadError />
  if (status === 'loading')
    return (
      <>
        <div className="listhead">
          <div>
            <h2 id="listCount">Closed deals</h2>
          </div>
        </div>
        <div className="skelrows" aria-hidden="true">
          {[0, 1, 2].map((i) => (
            <div key={i} className="skel" style={{ height: 64 }} />
          ))}
        </div>
      </>
    )

  const { oneType, conf, med } = summary

  return (
    <>
      <div className="listhead">
        <div>
          <h2 id="listCount">
            {list.length} closed deal{list.length === 1 ? '' : 's'}
            {q ? ' found' : ''}
          </h2>
          <p id="listSub">
            {!list.length ? null : !oneType ? (
              'Choose a property type to see the middle price per sqm.'
            ) : conf ? (
              <>
                Middle price <strong className="num">{peso(med)}</strong> per sqm <InfoButton tip="middle" />
                {'  '}
                <span className={`pill conf-${conf.lvl.toLowerCase()}`}>{conf.lvl} confidence</span>
              </>
            ) : (
              `A middle price needs at least 5 deals. These filters have ${list.length}.`
            )}
          </p>
        </div>
        <label>
          <span className="srl">Sort</span>
          <select
            id="sortBy"
            value={`${key}:${sort.dir}`}
            onChange={(e) => {
              const [k, d] = e.target.value.split(':') as [SortKey, SortDir]
              setSort(k, d)
            }}
          >
            {SORT_OPTS.map((o) => (
              <option key={o.v} value={o.v} hidden={o.split && !split} disabled={o.split && !split}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      <SearchBox />

      {q && outside > 0 && (
        <p className="searchnote" id="searchNote">
          <span>
            {outside} more {outside === 1 ? 'deal matches' : 'deals match'} outside your filters.
          </span>
          <button type="button" className="link" id="searchAll" onClick={widenFilters}>
            Show {outside === 1 ? 'it' : 'them'}
          </button>
        </p>
      )}

      <div className={'dtable' + (split ? ' bysize' : '')} id="cards">
        {!sorted.length ? (
          <Empty q={q} anyDeals={deals.length > 0} anywhere={everywhere > 0} onClear={clearFilters} />
        ) : (
          <>
            <div className="dhead">
              <div>Property</div>
              {split ? (
                <>
                  <SortHead k="lot" label="Lot" right cur={key} dir={sort.dir} className="c-lot" />
                  <SortHead k="floor" label="Floor" right cur={key} dir={sort.dir} className="c-floor" />
                </>
              ) : (
                <SortHead k="size" label="Size" cur={key} dir={sort.dir} />
              )}
              <SortHead k="pp" label="Per sqm" right cur={key} dir={sort.dir} />
            </div>
            {sorted.slice(0, limit).map((d) => (
              <Row key={d.id} d={d} open={d.id === selDeal} onToggle={() => setSelDeal(d.id === selDeal ? null : d.id)} />
            ))}
          </>
        )}
      </div>
      {sorted.length > LIMIT && (
        <button className="btn" id="more" type="button" onClick={() => setShowAll(!showAll)}>
          {showAll ? 'Show fewer' : `Show all ${sorted.length} deals`}
        </button>
      )}
    </>
  )
}

/** The pill search box (§7.1.3): 120 ms debounce, Escape and × clear. */
function SearchBox() {
  const query = useData((s) => s.query)
  const setQuery = useData((s) => s.setQuery)
  const [text, setText] = useState(query)
  // A search cleared elsewhere (`/deals?open=`, Market rates' "See the deals") empties the box too.
  const [prev, setPrev] = useState(query)
  if (query !== prev) {
    setPrev(query)
    if (!query && text) setText('')
  }
  const input = useRef<HTMLInputElement>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const run = (v: string, now = false) => {
    if (timer.current) clearTimeout(timer.current)
    if (now) setQuery(v)
    else timer.current = setTimeout(() => setQuery(v), 120)
  }
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current)
  }, [])
  return (
    <div className="searchbox">
      <Icon name="search" />
      <label htmlFor="dSearch" className="srl">
        Search closed deals
      </label>
      <input
        ref={input}
        type="search"
        id="dSearch"
        placeholder="Search block and lot, code or place"
        autoComplete="off"
        spellCheck={false}
        value={text}
        onChange={(e) => {
          setText(e.target.value)
          run(e.target.value)
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape' && text) {
            e.preventDefault()
            setText('')
            run('', true)
          }
        }}
      />
      {text && (
        <button
          type="button"
          className="sx"
          id="dSearchX"
          aria-label="Clear search"
          onClick={() => {
            setText('')
            run('', true)
            input.current?.focus()
          }}
        >
          &times;
        </button>
      )}
    </div>
  )
}

function SortHead({ k, label, right, cur, dir, className }: { k: SortKey; label: string; right?: boolean; cur: SortKey; dir: SortDir; className?: string }) {
  const setSort = useData((s) => s.setSort)
  const on = cur === k
  const arrow = (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d={on && dir === 'asc' ? 'M6 15l6-6 6 6' : 'M6 9l6 6 6-6'} />
    </svg>
  )
  return (
    <div className={[right ? 'r' : '', className ?? ''].join(' ').trim() || undefined}>
      <button
        type="button"
        className="sorth"
        data-sort={k}
        aria-pressed={on}
        aria-label={`Sort by ${label.toLowerCase()}${on ? (dir === 'asc' ? ', lowest first' : ', highest first') : ''}`}
        // Clicking the active header flips it; another header sorts by it, highest first.
        onClick={(e) => {
          // Focus stays on the header after a click; WebKit does not focus buttons on click by itself.
          e.currentTarget.focus()
          setSort(k, on ? (dir === 'asc' ? 'desc' : 'asc') : 'desc')
        }}
      >
        {right ? (
          <>
            {arrow}
            {label}
          </>
        ) : (
          <>
            {label}
            {arrow}
          </>
        )}
      </button>
    </div>
  )
}

/** One deal row (v2 06c §2.3); clicking it opens or closes its side panel. */
function Row({ d, open, onToggle }: { d: DealJSON; open: boolean; onToggle: () => void }) {
  const hov = useData((s) => s.hovDeal === d.id)
  const setHovDeal = useData((s) => s.setHovDeal)
  const f = d.type.form
  const blt = d.details || d.code || ''
  const words = blt.split(' ')
  const onKey = (e: KeyboardEvent) => {
    if (e.target !== e.currentTarget) return
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      onToggle()
    }
  }
  return (
    <div className="dwrap">
      <div
        className={'drow' + (open ? ' sel' : hov ? ' hov' : '')}
        data-id={d.id}
        onMouseEnter={() => setHovDeal(d.id)}
        onMouseLeave={() => setHovDeal(null)}
        tabIndex={0}
        role="button"
        aria-expanded={open}
        onClick={onToggle}
        onKeyDown={onKey}
      >
        {/* The row's name (§7.1.4) as hidden text, so it is the name without an aria-label that
            would not contain the visible text (WCAG 2.5.3); the visual cells are hidden from it. */}
        <span className="srl">{`${d.location.name}${d.details ? ' ' + d.details : ''}, ${d.listingId !== null ? 'Zeta listing, ' : ''}${d.type.name}, sold ${fmtDate(d.date)}, ${peso(d.pp)} per sqm`}</span>
        <div className="c-prop" aria-hidden="true">
          <span className="p1" title={d.location.name + (blt ? ` · ${blt}` : '')}>
            {d.location.name}
            {blt && (
              <span className="bl">
                {blt.length <= 14 ? (
                  <span className="nw">
                    <span className="dot">{'·'}</span>
                    {blt}
                  </span>
                ) : (
                  <>
                    <span className="nw">
                      <span className="dot">{'·'}</span>
                      {words[0]}
                    </span>{' '}
                    {words.slice(1).join(' ')}
                  </>
                )}
              </span>
            )}
          </span>
          <span className="p2">
            {d.listingId !== null && <span className="ztag">Zeta listing</span>}
            <span className="nw">{d.type.name}</span>
            <span className="nw">
              <span className="dot">{'·'}</span>
              {fmtMonth(d.date)}
            </span>
          </span>
        </div>
        <div className="c-size" aria-hidden="true">
          {f === 'lot' ? (
            <span>{sqm(d.area)} lot</span>
          ) : f === 'condo' ? (
            <span>{sqm(d.area)} floor</span>
          ) : (
            <>
              {d.lotArea ? <span>{sqm(d.lotArea)} lot</span> : null}
              <span>{sqm(d.area)} floor</span>
            </>
          )}
        </div>
        <div className="c-lot r" aria-hidden="true">{sqm(f === 'lot' ? d.area : d.lotArea)}</div>
        <div className="c-floor r" aria-hidden="true">{f === 'lot' ? '–' : sqm(d.area)}</div>
        <div className="c-pp" aria-hidden="true">{peso(d.pp)}</div>
      </div>
    </div>
  )
}

/** Empty states, first match wins (§7.1.7). Curly quotes around the query. */
function Empty({ q, anyDeals, anywhere, onClear }: { q: string; anyDeals: boolean; anywhere: boolean; onClear: () => void }) {
  const add = (
    <Link className="btn primary" href="/deals/new" style={{ marginTop: 8 }}>
      + Add a deal
    </Link>
  )
  if (!anyDeals)
    return (
      <div className="empty">
        <strong>No deals yet</strong>
        <span>Closed deals show up here and on the map.</span>
        {add}
      </div>
    )
  if (!q)
    return (
      <div className="empty">
        <strong>No matches</strong>
        <span>No closed deals match these filters.</span>
        <button type="button" className="btn" id="emptyClear" style={{ marginTop: 8 }} onClick={onClear}>
          Clear filters
        </button>
      </div>
    )
  return (
    <div className="empty">
      <strong>Nothing found</strong>
      <span>{anywhere ? `No deal matches “${q}” in these filters.` : `No deal matches “${q}”. If it is not saved yet, you can add it.`}</span>
      {!anywhere && add}
    </div>
  )
}
