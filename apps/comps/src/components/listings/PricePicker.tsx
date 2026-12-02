'use client'

import { useEffect, useRef, useState } from 'react'

import { Icon } from '@/components/Icon'
import { SegButtons } from '@/components/SegButtons'
import { lPriceLabel, parsePeso, parsePesoHint, prShort, prSteps, type Mode } from '@/lib/listings'
import { priceBins, typeKeyOfListing } from '@/lib/listings/view'
import { useData } from '@/lib/store'

import { useListingRows, useShownListings } from './useListingRows'

/** The picker's last For sale / For rent choice, while the page is open (06a §3 item 1). */
let lastMode: Mode = 'Sale'

/**
 * The price button and its pop-up (06a §3, 04 §2.8): For sale / For rent, the histogram, the
 * two-thumb slider over the price steps (the far right means no maximum), the Minimum and Maximum
 * boxes, the hint, and Reset / "Show {n} listings".
 */
export function PricePicker({ count }: { count: number }) {
  const bar = useData((s) => s.lst.bar)
  const [open, setOpen] = useState(false)
  const btn = useRef<HTMLButtonElement>(null)
  const pop = useRef<HTMLDivElement>(null)
  const mode: Mode = bar.mode || lastMode
  const on = bar.lo !== null || bar.hi !== null

  useEffect(() => {
    if (!open) return
    const onDown = (e: PointerEvent) => {
      if (!pop.current?.contains(e.target as Node) && !btn.current?.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.preventDefault()
      e.stopImmediatePropagation()
      setOpen(false)
      btn.current?.focus()
    }
    document.addEventListener('pointerdown', onDown)
    document.addEventListener('keydown', onKey, true)
    return () => {
      document.removeEventListener('pointerdown', onDown)
      document.removeEventListener('keydown', onKey, true)
    }
  }, [open])

  return (
    <span className="lprwrap">
      <button
        ref={btn}
        type="button"
        id="lPrice"
        className={'lprbtn' + (on ? ' on' : '')}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-controls={open ? 'lPricePop' : undefined}
        onClick={() => setOpen(!open)}
      >
        <span>{lPriceLabel(bar.mode || 'Sale', bar.lo, bar.hi)}</span>
        <Icon name="priceChevron" className={'chev' + (open ? ' up' : '')} />
      </button>
      {open && (
        <div className="lprpop" id="lPricePop" role="dialog" aria-label="Price" ref={pop}>
          <PricePop mode={mode} count={count} onDone={() => {
            setOpen(false)
            btn.current?.focus()
          }} />
        </div>
      )}
    </span>
  )
}

function PricePop({ mode, count, onDone }: { mode: Mode; count: number; onDone: () => void }) {
  const bar = useData((s) => s.lst.bar)
  const setLst = useData((s) => s.setLst)
  const rows = useListingRows()
  const shown = useShownListings()
  const [box, setBox] = useState<{ lo: string | null; hi: string | null }>({ lo: null, hi: null })
  const [bad, setBad] = useState(false)

  const highest = Math.max(0, ...rows.filter((r) => r.l.mode === mode && (!bar.type || typeKeyOfListing(r.l) === bar.type)).map((r) => r.l.price ?? 0))
  const steps = prSteps(mode, highest)
  const last = steps.length - 1
  const idxOf = (v: number | null, dflt: number) => {
    if (v === null) return dflt
    let best = 0
    for (let i = 0; i < steps.length; i++) if (Math.abs(steps[i] - v) < Math.abs(steps[best] - v)) best = i
    return best
  }
  const loI = idxOf(bar.lo, 0)
  const hiI = idxOf(bar.hi, last)
  const bins = priceBins(shown.inTabNoPrice.filter((r) => r.l.mode === mode && r.l.price).map((r) => r.l.price!), steps)

  /** A price only means something for one mode: setting one sets the bar's mode too. */
  const setPrice = (lo: number | null, hi: number | null) => {
    if (lo !== null && lo <= 0) lo = null
    if (lo !== null && hi !== null && lo > hi) [lo, hi] = [hi, lo]
    const cur = useData.getState().lst.bar
    setLst({ bar: { ...cur, mode: lo === null && hi === null ? cur.mode : cur.mode || mode, lo, hi }, showAll: false })
  }
  const switchMode = (m: Mode) => {
    lastMode = m
    setBad(false)
    setBox({ lo: null, hi: null })
    const cur = useData.getState().lst.bar
    setLst({ bar: { ...cur, mode: cur.mode ? m : '', lo: null, hi: null }, showAll: false })
  }
  const readBox = (which: 'lo' | 'hi') => {
    const t = box[which]
    if (t === null) return
    setBox((b) => ({ ...b, [which]: null }))
    if (!t.trim()) {
      setBad(false)
      return setPrice(which === 'lo' ? null : bar.lo, which === 'hi' ? null : bar.hi)
    }
    const v = parsePeso(t, mode)
    if (Number.isNaN(v)) return setBad(true)
    setBad(false)
    setPrice(which === 'lo' ? v : bar.lo, which === 'hi' ? v : bar.hi)
  }
  const pa = (loI / last) * 100
  const pb = (hiI / last) * 100

  return (
    <>
      <SegButtons
        className="segb lprseg"
        options={[['Sale', 'For sale'], ['Rent', 'For rent']]}
        value={mode}
        label="For sale or for rent"
        onPick={(v) => v && v !== mode && switchMode(v as Mode)}
      />
      <div className="hist lprhist" aria-hidden="true">
        {bins.map((h, i) => {
          const mid = ((i + 0.5) / bins.length) * 100
          return <i key={i} className={mid >= pa && mid <= pb ? 'in' : undefined} style={{ height: `${h}%` }} />
        })}
      </div>
      <div className="dual">
        <div className="trk" />
        <div className="fill" style={{ left: `${pa}%`, right: `${100 - pb}%` }} />
        <input
          type="range"
          className="lo"
          min={0}
          max={last}
          step={1}
          value={loI}
          aria-label="Minimum price"
          aria-valuetext={loI === 0 ? 'No minimum' : prShort(mode, steps[loI])}
          onChange={(e) => {
            const i = Math.min(Number(e.target.value), hiI)
            setPrice(i === 0 ? null : steps[i], bar.hi)
          }}
        />
        <input
          type="range"
          className="hi"
          min={0}
          max={last}
          step={1}
          value={hiI}
          aria-label="Maximum price"
          aria-valuetext={hiI === last ? 'No maximum' : prShort(mode, steps[hiI])}
          onChange={(e) => {
            const i = Math.max(Number(e.target.value), loI)
            setPrice(bar.lo, i === last ? null : steps[i])
          }}
        />
      </div>
      <div className="mm">
        <label>
          Minimum
          <input
            id="lPrMin"
            inputMode="decimal"
            placeholder="No minimum"
            value={box.lo ?? (bar.lo === null ? '' : prShort(mode, bar.lo))}
            onChange={(e) => setBox((b) => ({ ...b, lo: e.target.value }))}
            onFocus={() => setBox((b) => ({ ...b, lo: b.lo ?? (bar.lo === null ? '' : prShort(mode, bar.lo)) }))}
            onBlur={() => readBox('lo')}
            onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
          />
        </label>
        <span aria-hidden="true">to</span>
        <label>
          Maximum
          <input
            id="lPrMax"
            inputMode="decimal"
            placeholder="No maximum"
            value={box.hi ?? (bar.hi === null ? '' : prShort(mode, bar.hi))}
            onChange={(e) => setBox((b) => ({ ...b, hi: e.target.value }))}
            onFocus={() => setBox((b) => ({ ...b, hi: b.hi ?? (bar.hi === null ? '' : prShort(mode, bar.hi)) }))}
            onBlur={() => readBox('hi')}
            onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
          />
        </label>
      </div>
      <p className={'lprhint' + (bad ? ' bad' : '')} aria-live="polite">
        {bad ? parsePesoHint(mode) : mode === 'Rent' ? 'Monthly rent. Type amounts like 25k or 25,000.' : 'Type amounts like 8M or 8,000,000.'}
      </p>
      <div className="lprfoot">
        <button
          type="button"
          className="btn"
          onClick={() => {
            setBad(false)
            setBox({ lo: null, hi: null })
            setPrice(null, null)
          }}
        >
          Reset
        </button>
        <button type="button" className="btn primary" id="lPrShow" onClick={onDone}>
          Show {count} listing{count === 1 ? '' : 's'}
        </button>
      </div>
    </>
  )
}
