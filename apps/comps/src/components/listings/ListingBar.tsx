'use client'

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react'

import { SheetView } from '@/components/filters/FiltersSheet'
import { Icon } from '@/components/Icon'
import { typeOrder } from '@/lib/deals'
import type { Fx } from '@/lib/filters'
import { lBadge, lBarOn, typeKeyOfListing, type LMode } from '@/lib/listings/view'
import { CATEGORIES } from '@/lib/settings'
import { useData } from '@/lib/store'

import { PricePicker } from './PricePicker'
import { useNarrow } from './useNarrow'
import { useListingRows, useShownListings } from './useListingRows'

/** Search runs this long after the last key (06a §2). */
const SEARCH_MS = 120

/**
 * The listing filter bar (06a §1 item 2): search, "Sale and rent", the price button, "Property
 * type", Filters with its badge, and "Clear". Each dropdown is as wide as the choice showing.
 */
export function ListingBar({ searchRef, right }: { searchRef: RefObject<HTMLInputElement | null>; right?: ReactNode }) {
  const lst = useData((s) => s.lst)
  const types = useData((s) => s.types)
  const setLst = useData((s) => s.setLst)
  const setLType = useData((s) => s.setLType)
  const setLMode = useData((s) => s.setLMode)
  const clear = useData((s) => s.clearListingFilters)
  const rows = useListingRows()
  const shown = useShownListings()
  const [text, setText] = useState(lst.query)
  const [sheet, setSheet] = useState(false)
  const narrow = useNarrow()
  const filtersBtn = useRef<HTMLButtonElement>(null)
  const modeSel = useRef<HTMLSelectElement>(null)
  const typeSel = useRef<HTMLSelectElement>(null)

  // The box follows the store when something else clears the search ("Clear filters").
  const [seen, setSeen] = useState(lst.query)
  if (seen !== lst.query) {
    setSeen(lst.query)
    if (lst.query !== text) setText(lst.query)
  }
  useEffect(() => {
    if (text === useData.getState().lst.query) return
    const t = setTimeout(() => setLst({ query: text, showAll: false }), SEARCH_MS)
    return () => clearTimeout(t)
  }, [text, setLst])

  const used = useMemo(() => new Set(rows.map((r) => r.l.typeId)), [rows])
  const typeOpts = typeOrder(types).filter((t) => !t.hidden || used.has(t.id))
  const n = lBadge(lst.bar, types)
  const on = lBarOn(lst.bar, text, types)
  const sheetRows = useMemo(() => rows.map((r) => ({ ...r.frow, tkey: typeKeyOfListing(r.l) })), [rows])
  const modeText = lst.bar.mode === 'Sale' ? 'For sale' : lst.bar.mode === 'Rent' ? 'For rent' : 'Sale and rent'
  const typeText = typeOpts.find((t) => `id:${t.id}` === lst.bar.type)?.name ?? 'Any type'
  useFitWidth(modeSel, modeText)
  useFitWidth(typeSel, typeText)

  return (
    <div className="lbar" role="group" aria-label="Listing filters">
      <div className="lsearch">
        <Icon name="search" className="lsicon" />
        <label className="srl" htmlFor="lq">
          Search listings
        </label>
        <input
          ref={searchRef}
          id="lq"
          type="search"
          autoComplete="off"
          placeholder={narrow ? 'City, subdivision, code or seller' : 'City, subdivision, block and lot, code or seller'}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape' && text) {
              // Clears the box only: an open panel stays open.
              e.preventDefault()
              e.stopPropagation()
              e.nativeEvent.stopImmediatePropagation()
              setText('')
              setLst({ query: '', showAll: false })
            }
          }}
        />
        {text && (
          <button
            type="button"
            className="lsx"
            aria-label="Clear search"
            onClick={() => {
              setText('')
              setLst({ query: '', showAll: false })
              searchRef.current?.focus()
            }}
          >
            &times;
          </button>
        )}
      </div>
      <div className="lpills">
        <label>
          <span className="srl">For sale or for rent</span>
          <select ref={modeSel} id="lMode" className={lst.bar.mode ? 'on' : undefined} value={lst.bar.mode} onChange={(e) => setLMode(e.target.value as LMode)}>
            <option value="">Sale and rent</option>
            <option value="Sale">For sale</option>
            <option value="Rent">For rent</option>
          </select>
        </label>
        <PricePicker count={shown.list.length} />
        <label>
          <span className="srl">Property type</span>
          <select ref={typeSel} id="lType" className={lst.bar.type ? 'on' : undefined} value={lst.bar.type} onChange={(e) => setLType(e.target.value)}>
            <option value="">Any type</option>
            {CATEGORIES.map((c) => {
              const ts = typeOpts.filter((t) => t.category === c)
              return ts.length ? (
                <optgroup key={c} label={c}>
                  {ts.map((t) => (
                    <option key={t.id} value={`id:${t.id}`}>
                      {t.name}
                    </option>
                  ))}
                </optgroup>
              ) : null
            })}
          </select>
        </label>
        <button
          ref={filtersBtn}
          className={'filterbtn' + (n ? ' on' : '')}
          id="lMore"
          type="button"
          aria-haspopup="dialog"
          aria-label={n ? `Filters, ${n} on` : 'Filters'}
          onClick={() => setSheet(true)}
        >
          <Icon name="filters" />
          <span>Filters</span>
          {n > 0 && <span className="badge">{n}</span>}
        </button>
        {on && (
          <button
            className="textbtn"
            id="lClear"
            type="button"
            onClick={() => {
              setText('')
              clear()
            }}
          >
            Clear
          </button>
        )}
      </div>
      {right}
      <SheetView
        open={sheet}
        onClose={() => {
          setSheet(false)
          filtersBtn.current?.focus()
        }}
        scope="listings"
        fType={lst.bar.type}
        fx={lst.bar.fx}
        rows={sheetRows}
        keyOf={(r) => r.tkey}
        setFx={(fx: Fx) => setLst({ bar: { ...useData.getState().lst.bar, fx }, showAll: false })}
        resetFx={() => setLst({ bar: { ...useData.getState().lst.bar, fx: {} }, showAll: false })}
        showText={`Show ${shown.list.length} listing${shown.list.length === 1 ? '' : 's'}`}
      />
    </div>
  )
}

/**
 * A select only as wide as the choice showing, measured with the loaded font (06a §1), so the bar
 * stays on one line from 761 px up.
 */
function useFitWidth(ref: RefObject<HTMLSelectElement | null>, text: string) {
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const fit = () => {
      const cs = getComputedStyle(el)
      const ctx = document.createElement('canvas').getContext('2d')
      if (!ctx) return
      ctx.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`
      const pad = parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight) + parseFloat(cs.borderLeftWidth) + parseFloat(cs.borderRightWidth)
      el.style.width = `${Math.ceil(ctx.measureText(text).width + pad + 2)}px`
    }
    fit()
    void document.fonts?.ready.then(fit)
  }, [ref, text])
}
