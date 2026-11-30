'use client'

import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'

import { addDays, addMonths, clampDay, DAYS, dayName, defaultRange, isISODate, monthGrid, MONTHS, weekday } from '@/lib/calendar'
import { fmtDate, manilaISO } from '@/lib/format'

/** Only one calendar is open at a time (v2 05 §6.3). */
let closeOpen: (() => void) | null = null

type Props = {
  id: string
  value: string
  onChange: (iso: string) => void
  /** Allowed range, ISO days. Defaults: 1 Jan 1990 to 31 Dec of 10 years ahead. */
  min?: string
  max?: string
  invalid?: boolean
  describedBy?: string
  /** The id of the field's label text; the button reads "{label} {date}". */
  labelledBy?: string
}

/**
 * The app's date field (v2 05 §6.3): a 44 px button showing "26 Nov 2026" or "Pick a date", and
 * a calendar pop-up under it (above when there is no room) with month and year menus, a Sunday
 * first grid, "Today" and "Clear". Keys: arrows by day and week, Page Up/Down by month (Shift: by
 * year), Home/End to the week's ends, Enter or Space picks, Escape closes; focus returns to the
 * field. It sits beside its field (not in a portal), so it also works inside a modal dialog.
 */
export function DateField({ id, value, onChange, min, max, invalid, describedBy, labelledBy }: Props) {
  const today = manilaISO()
  const range = defaultRange(today)
  const lo = min ?? range.min
  const hi = max ?? range.max
  const btn = useRef<HTMLButtonElement>(null)
  const pop = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  const [focus, setFocus] = useState(() => clampDay(isISODate(value) ? value : today, lo, hi))
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null)
  const moveFocus = useRef(false)

  const close = (back = true) => {
    setOpen(false)
    if (closeOpen === closeMe) closeOpen = null
    if (back) btn.current?.focus()
  }
  const closeMe = () => close(false)
  const show = () => {
    closeOpen?.()
    closeOpen = closeMe
    setFocus(clampDay(isISODate(value) ? value : today, lo, hi))
    moveFocus.current = true
    setOpen(true)
  }

  // Under the field, or above it when there is no room below; follows the field on scroll.
  useLayoutEffect(() => {
    if (!open) return
    const place = () => {
      const b = btn.current?.getBoundingClientRect()
      const h = pop.current?.offsetHeight ?? 360
      const w = pop.current?.offsetWidth ?? 320
      if (!b) return
      const below = b.bottom + 6
      const top = below + h > window.innerHeight - 8 && b.top - 6 - h > 8 ? b.top - 6 - h : below
      setPos({ left: Math.max(8, Math.min(window.innerWidth - w - 8, b.left)), top })
    }
    place()
    window.addEventListener('scroll', place, true)
    window.addEventListener('resize', place)
    return () => {
      window.removeEventListener('scroll', place, true)
      window.removeEventListener('resize', place)
    }
  }, [open])

  // A click outside closes it.
  useEffect(() => {
    if (!open) return
    const onDown = (e: PointerEvent) => {
      if (!pop.current?.contains(e.target as Node) && !btn.current?.contains(e.target as Node)) close(false)
    }
    document.addEventListener('pointerdown', onDown)
    return () => document.removeEventListener('pointerdown', onDown)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  // Keyboard focus follows the focused day, once the pop-up is placed (it is hidden until then).
  useEffect(() => {
    if (!open || !pos || !moveFocus.current) return
    moveFocus.current = false
    pop.current?.querySelector<HTMLButtonElement>(`button[data-day="${focus}"]`)?.focus()
  }, [open, focus, pos])

  const go = (d: string) => {
    moveFocus.current = true
    setFocus(clampDay(d, lo, hi))
  }
  const pick = (d: string) => {
    if (d < lo || d > hi) return
    onChange(d)
    close()
  }
  const onGridKey = (e: KeyboardEvent) => {
    const k = e.key
    const step: Record<string, () => string> = {
      ArrowLeft: () => addDays(focus, -1),
      ArrowRight: () => addDays(focus, 1),
      ArrowUp: () => addDays(focus, -7),
      ArrowDown: () => addDays(focus, 7),
      PageUp: () => addMonths(focus, e.shiftKey ? -12 : -1),
      PageDown: () => addMonths(focus, e.shiftKey ? 12 : 1),
      Home: () => addDays(focus, -weekday(focus)),
      End: () => addDays(focus, 6 - weekday(focus)),
    }
    if (step[k]) {
      e.preventDefault()
      go(step[k]())
    } else if (k === 'Enter' || k === ' ') {
      e.preventDefault()
      pick(focus)
    }
  }

  const [fy, fm] = [Number(focus.slice(0, 4)), Number(focus.slice(5, 7)) - 1]
  const days = monthGrid(fy, fm)
  const years: number[] = []
  for (let y = Number(hi.slice(0, 4)); y >= Number(lo.slice(0, 4)); y--) years.push(y)
  const setYM = (y: number, m: number) => go(addMonths(focus, (y - fy) * 12 + (m - fm)))
  const empty = !isISODate(value)

  return (
    <span className="datefw">
      <button
        ref={btn}
        type="button"
        id={id}
        className={'datef' + (open ? ' open' : '') + (empty ? ' empty' : '')}
        aria-haspopup="dialog"
        aria-expanded={open}
        data-invalid={invalid || undefined}
        aria-describedby={describedBy}
        aria-labelledby={labelledBy ? `${labelledBy} ${id}` : undefined}
        data-value={value}
        onClick={() => (open ? close() : show())}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <rect x="3.5" y="5" width="17" height="15.5" rx="2.5" />
          <path d="M3.5 10h17M8 3v4M16 3v4" />
        </svg>
        <span>{empty ? 'Pick a date' : fmtDate(value)}</span>
      </button>
      {open && (
        <div
          ref={pop}
          className="calpop"
          role="dialog"
          aria-label="Pick a date"
          style={pos ? { left: pos.left, top: pos.top } : { visibility: 'hidden' }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.preventDefault()
              e.stopPropagation()
              close()
            }
          }}
        >
          <div className="calhead">
            <button type="button" className="calnav" aria-label="Previous month" disabled={addMonths(focus, -1).slice(0, 7) < lo.slice(0, 7)} onClick={() => go(addMonths(focus, -1))}>
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M15 6l-6 6 6 6" />
              </svg>
            </button>
            <select aria-label="Month" value={fm} onChange={(e) => setYM(fy, Number(e.target.value))}>
              {MONTHS.map((m, i) => (
                <option key={m} value={i}>
                  {m}
                </option>
              ))}
            </select>
            <select aria-label="Year" value={fy} onChange={(e) => setYM(Number(e.target.value), fm)}>
              {years.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
            <button type="button" className="calnav" aria-label="Next month" disabled={addMonths(focus, 1).slice(0, 7) > hi.slice(0, 7)} onClick={() => go(addMonths(focus, 1))}>
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M9 6l6 6-6 6" />
              </svg>
            </button>
          </div>
          <div className="calgrid" role="grid" aria-label={`${MONTHS[fm]} ${fy}`} onKeyDown={onGridKey}>
            <div role="row" className="calrow calwd">
              {DAYS.map((d) => (
                <span key={d} role="columnheader" aria-label={d}>
                  {d.slice(0, 2)}
                </span>
              ))}
            </div>
            {[0, 1, 2, 3, 4, 5].map((w) => (
              <div role="row" className="calrow" key={w}>
                {days.slice(w * 7, w * 7 + 7).map((d) => {
                  const out = d < lo || d > hi
                  const other = Number(d.slice(5, 7)) - 1 !== fm
                  return (
                    <span role="gridcell" key={d} aria-selected={d === value}>
                      <button
                        type="button"
                        data-day={d}
                        tabIndex={d === focus ? 0 : -1}
                        aria-label={dayName(d)}
                        aria-disabled={out || undefined}
                        className={['calday', other ? 'other' : '', d === today ? 'today' : '', d === value ? 'on' : '', out ? 'out' : ''].filter(Boolean).join(' ')}
                        onClick={() => pick(d)}
                        onFocus={() => d !== focus && !out && setFocus(d)}
                      >
                        {Number(d.slice(8))}
                      </button>
                    </span>
                  )
                })}
              </div>
            ))}
          </div>
          <div className="calfoot">
            {today >= lo && today <= hi ? (
              <button type="button" className="link" onClick={() => pick(today)}>
                Today
              </button>
            ) : (
              <span />
            )}
            {!empty && (
              <button
                type="button"
                className="link"
                onClick={() => {
                  onChange('')
                  close()
                }}
              >
                Clear
              </button>
            )}
          </div>
        </div>
      )}
    </span>
  )
}
