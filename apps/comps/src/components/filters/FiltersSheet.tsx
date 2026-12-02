'use client'

import { useEffect, useRef, useState } from 'react'

import {
  NO_TYPE_NOTE,
  clampRange,
  rangeInfo,
  rangeText,
  typeInfoOf,
  visibleDefs,
  type ExactKey,
  type FDef,
  type FRow,
  type FScope,
  type Fx,
  type Range,
  type RangeInfo,
} from '@/lib/filters'
import { shownDeals } from '@/components/deals/useShownDeals'
import { SegButtons } from '@/components/SegButtons'
import { useCompsDeals, useData } from '@/lib/store'

/**
 * The Filters sheet (v2 05 §6.10, 04 §14): only the filters that fit the type, sliders first,
 * then choice buttons (no "Any"; tap again to clear; count filters with "Use exact match"), then
 * selects. A × closes it; Reset and "Show {n} deals" sit in the foot. Every change applies at
 * once; the button counts what the list will show (search included on Closed deals, R8).
 */
export function FiltersSheet({ open, countSearch, onClose }: { open: boolean; countSearch: boolean; onClose: () => void }) {
  const bar = useData((s) => s.bar)
  const types = useData((s) => s.types)
  const deals = useCompsDeals()
  const query = useData((s) => s.query)
  const setFx = useData((s) => s.setFx)
  const resetFx = useData((s) => s.resetFx)
  const shown = shownDeals(deals, types, bar, query)
  const n = (countSearch ? shown.list : shown.inFilters).length
  return (
    <SheetView
      open={open}
      onClose={onClose}
      scope="deals"
      fType={bar.fType}
      fx={bar.fx}
      rows={deals}
      setFx={setFx}
      resetFx={resetFx}
      showText={`Show ${n} deal${n === 1 ? '' : 's'}`}
    />
  )
}

type SheetProps<R extends FRow> = {
  open: boolean
  onClose: () => void
  scope: FScope
  fType: string
  fx: Fx
  /** Every record of the screen: the sliders' ends and histograms. */
  rows: readonly R[]
  keyOf?: (r: R) => string
  setFx: (fx: Fx) => void
  resetFx: () => void
  showText: string
}

/** The sheet itself, for either screen's bar. */
export function SheetView<R extends FRow>({ open, onClose, scope, fType, fx, rows, keyOf, setFx, resetFx, showText }: SheetProps<R>) {
  const ref = useRef<HTMLDialogElement>(null)
  const title = useRef<HTMLHeadingElement>(null)
  const types = useData((s) => s.types)

  useEffect(() => {
    const d = ref.current!
    if (open && !d.open) {
      d.showModal()
      title.current?.focus()
    } else if (!open && d.open) d.close()
  }, [open])

  const t = typeInfoOf(fType, types)
  const defs = visibleDefs(t, scope)
  const bar = { fType, fx }
  const put = (k: FDef['k'] | ExactKey, v: Fx[FDef['k']] | undefined) => {
    const next: Record<string, unknown> = { ...fx }
    if (v === undefined || v === '') delete next[k]
    else next[k] = v
    setFx(next as Fx)
  }

  return (
    <dialog
      ref={ref}
      id="filterDlg"
      className="sheet"
      aria-labelledby="filterT"
      onClose={onClose}
      onClick={(e) => {
        if (e.target === ref.current) ref.current.close()
      }}
    >
      <div className="sheethead">
        <h3 id="filterT" tabIndex={-1} ref={title}>
          Filters
        </h3>
        <button type="button" className="sheetx" id="fClose" aria-label="Close filters" onClick={() => ref.current?.close()}>
          &times;
        </button>
      </div>
      <div className="sheetbody" id="filterBody">
        {!t && <p className="fnote">{NO_TYPE_NOTE}</p>}
        {open &&
          defs.map((d) =>
            d.kind === 'range' ? (
              <RangeSection key={`${bar.fType}-${d.k}`} def={d} info={rangeInfo(d, rows, bar.fType, t, keyOf)} value={bar.fx[d.k] as Range | undefined} onChange={(v) => put(d.k, v)} />
            ) : (
              <div className="fsec" key={d.k}>
                <span className="k" id={`fk-${d.k}`}>
                  {d.label}
                </span>
                {d.kind === 'select' ? (
                  <select data-fk={d.k} aria-labelledby={`fk-${d.k}`} value={(bar.fx[d.k] as string) ?? ''} onChange={(e) => put(d.k, e.target.value)}>
                    {d.opts!.map(([v, l]) => (
                      <option key={v} value={v}>
                        {l}
                      </option>
                    ))}
                  </select>
                ) : (
                  <>
                    <SegButtons
                      options={d.exact && bar.fx[`${d.k}x` as ExactKey] ? d.opts!.map(([v], i) => [v, d.exact![i]] as const) : d.opts!}
                      value={bar.fx[d.k] as string | undefined}
                      optional
                      labelledBy={`fk-${d.k}`}
                      attrs={(v) => ({ 'data-fk': d.k, 'data-v': v })}
                      onPick={(v) => put(d.k, v)}
                    />
                    {d.exact && (
                      <label className="fexact">
                        <input
                          type="checkbox"
                          data-fx={`${d.k}x`}
                          checked={!!bar.fx[`${d.k}x` as ExactKey]}
                          onChange={(e) => put(`${d.k}x` as ExactKey, e.target.checked ? '1' : undefined)}
                        />
                        Use exact match
                      </label>
                    )}
                  </>
                )}
              </div>
            ),
          )}
      </div>
      <div className="sheetfoot">
        <button type="button" className="btn" id="fReset" onClick={resetFx}>
          Reset
        </button>
        <button type="button" className="btn primary" id="fDone" onClick={() => ref.current?.close()}>
          {showText}
        </button>
      </div>
    </dialog>
  )
}

/** A dual range slider with histogram and Min/Max boxes (§7.1.6 "Range sliders"). */
function RangeSection({ def, info, value, onChange }: { def: FDef; info: RangeInfo; value: Range | undefined; onChange: (v: Range | undefined) => void }) {
  const [lo, hi] = value ?? [info.min, info.max]
  // The boxes hold what is typed until the change event applies it.
  const [box, setBox] = useState<{ lo: string; hi: string } | null>(null)
  const name = def.label.toLowerCase()
  const span = info.max - info.min
  const pa = ((lo - info.min) / span) * 100
  const pb = ((hi - info.min) / span) * 100
  const mx = Math.max(...info.bins) || 1
  const apply = (a: number, b: number) => onChange(clampRange(info, a, b))
  return (
    <div className="fsec" data-range={def.k}>
      <span className="k" id={`fk-${def.k}`}>
        {def.label}
        <small className="rvt">{rangeText(info, lo, hi)}</small>
      </span>
      {info.n >= 2 && (
        <div className="hist" aria-hidden="true">
          {info.bins.map((c, i) => {
            const mid = ((i + 0.5) / 24) * 100
            return <i key={i} className={mid >= pa && mid <= pb ? 'in' : undefined} style={{ height: `${c ? 8 + (c / mx) * 92 : 0}%` }} />
          })}
        </div>
      )}
      <div className="dual">
        <div className="trk" />
        <div className="fill" style={{ left: `${pa}%`, right: `${100 - pb}%` }} />
        <input type="range" className="lo" min={info.min} max={info.max} step={info.step} value={lo} aria-label={`Minimum ${name}`} onChange={(e) => apply(Math.min(Number(e.target.value), hi), hi)} />
        <input type="range" className="hi" min={info.min} max={info.max} step={info.step} value={hi} aria-label={`Maximum ${name}`} onChange={(e) => apply(lo, Math.max(Number(e.target.value), lo))} />
      </div>
      <div className="mm">
        <label>
          Min
          <input
            type="number"
            className="nlo"
            inputMode="numeric"
            value={box?.lo ?? String(lo)}
            onChange={(e) => setBox({ lo: e.target.value, hi: box?.hi ?? String(hi) })}
            onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
            onBlur={() => {
              if (!box) return
              apply(box.lo === '' ? info.min : Number(box.lo), hi)
              setBox(null)
            }}
          />
        </label>
        <span aria-hidden="true">to</span>
        <label>
          Max
          <input
            type="number"
            className="nhi"
            inputMode="numeric"
            value={box?.hi ?? String(hi)}
            onChange={(e) => setBox({ lo: box?.lo ?? String(lo), hi: e.target.value })}
            onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
            onBlur={() => {
              if (!box) return
              apply(lo, box.hi === '' ? info.max : Number(box.hi))
              setBox(null)
            }}
          />
        </label>
      </div>
    </div>
  )
}
