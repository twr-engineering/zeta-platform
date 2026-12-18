'use client'

import { forwardRef, useId, useImperativeHandle, useMemo, useRef, useState } from 'react'

import type { CityJSON, LocationJSON } from '@/lib/data'
import type { PlaceGroup } from '@/lib/pool'

export const PLACE_HELP = 'Type the name, like Xavier Estates, and pick it. Not on the list? Pick "+ Add" at the bottom.'
const squash = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '')

type Opt = { value: string; name: string; sub: string; group: string }

type Props = {
  id: string
  groups: PlaceGroup[]
  cities: CityJSON[]
  /** The picked value: a place id, a legacy marker, or ''. */
  value: string
  /** A legacy name kept as a choice when editing a deal saved under it. */
  legacy?: { value: string; name: string } | null
  onPick: (value: string) => void
  /** "+ Add": opens the place dialog, with the typed name when there is one. */
  onAdd: (typed: string) => void
  invalid?: boolean
  disabled?: boolean
  errorId?: string
  /** The id of the field's label text. */
  labelledBy?: string
}

/**
 * The place picker (v2 05 §6.4): a search box over the places, grouped per city ("{city}:
 * Subdivisions and projects", the city only with more than one), each with "{barangay}, {city}"
 * under its name; "+ Add “{typed}” as a new place" or "+ Add a new subdivision or area" at the
 * bottom. ARIA 1.2 combobox: arrows move, Enter picks, Escape closes and puts the name back.
 */
export const PlacePicker = forwardRef<{ focus: () => void }, Props>(function PlacePicker({ id, groups, cities, value, legacy, onPick, onAdd, invalid, disabled, errorId, labelledBy }, ref) {
  const input = useRef<HTMLInputElement>(null)
  useImperativeHandle(ref, () => ({ focus: () => input.current?.focus() }))
  const uid = useId()
  const listId = `${id}-list`
  const helpId = `${id}-help`
  const [open, setOpen] = useState(false)
  const [text, setText] = useState<string | null>(null)
  const [active, setActive] = useState(0)
  const [focused, setFocused] = useState(false)

  const brgy = useMemo(() => {
    const m = new Map<number, string>()
    for (const c of cities) for (const b of c.barangays) m.set(b.id, b.name)
    return m
  }, [cities])
  const cityName = useMemo(() => new Map(cities.map((c) => [c.id, c.name])), [cities])
  const sub = (l: LocationJSON) => {
    const b = l.barangayId !== null ? brgy.get(l.barangayId) : undefined
    const c = cityName.get(l.cityId) ?? ''
    return b ? `${b}, ${c}` : c
  }
  const all: Opt[] = useMemo(
    () => [
      ...(legacy ? [{ value: legacy.value, name: legacy.name, sub: 'Not in Settings', group: 'legacy' }] : []),
      ...groups.flatMap((g) => g.places.map((l) => ({ value: String(l.id), name: l.name, sub: sub(l), group: g.key }))),
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [groups, legacy, brgy, cityName],
  )
  const picked = all.find((o) => o.value === value) ?? null
  const q = (text ?? '').trim()
  const shown = q ? all.filter((o) => o.name.toLowerCase().includes(q.toLowerCase()) || (!!squash(q) && squash(o.name).includes(squash(q)))) : all
  const exact = !!q && all.some((o) => o.name.toLowerCase() === q.toLowerCase())
  const addLabel = q.length >= 2 && !exact ? `+ Add “${q}” as a new place` : '+ Add a new subdivision or area'
  // The add row is the last item the arrows reach.
  const count = shown.length + 1
  const act = Math.min(active, count - 1)
  const optId = (i: number) => `${uid}-o${i}`

  const close = () => {
    setOpen(false)
    setText(null)
  }
  const choose = (i: number) => {
    if (i === shown.length) {
      close()
      onAdd(q.length >= 2 && !exact ? q : '')
      return
    }
    const o = shown[i]
    if (!o) return
    onPick(o.value)
    close()
  }

  const titled = (key: string) => (key === 'legacy' ? 'Not in Settings' : (groups.find((g) => g.key === key)?.label ?? ''))
  const byGroup: { key: string; opts: { o: Opt; i: number }[] }[] = []
  shown.forEach((o, i) => {
    const last = byGroup[byGroup.length - 1]
    if (last && last.key === o.group) last.opts.push({ o, i })
    else byGroup.push({ key: o.group, opts: [{ o, i }] })
  })

  const display = text ?? picked?.name ?? ''
  return (
    <div className="placepick">
      <div className="ppbox">
        <svg viewBox="0 0 24 24" aria-hidden="true" className="ppsearch">
          <circle cx="11" cy="11" r="6.5" />
          <path d="M16 16l4.5 4.5" />
        </svg>
        <input
          ref={input}
          id={id}
          disabled={disabled}
          type="text"
          role="combobox"
          autoComplete="off"
          spellCheck={false}
          placeholder="Type a name to search"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-labelledby={labelledBy}
          aria-activedescendant={open ? optId(act) : undefined}
          aria-describedby={[helpId, invalid && errorId ? errorId : ''].filter(Boolean).join(' ')}
          aria-invalid={invalid || undefined}
          data-value={value}
          value={display}
          onFocus={(e) => {
            setFocused(true)
            e.currentTarget.select()
          }}
          onClick={() => {
            if (!open) {
              setActive(Math.max(0, shown.findIndex((o) => o.value === value)))
              setOpen(true)
            }
          }}
          onBlur={() => {
            setFocused(false)
            close()
          }}
          onChange={(e) => {
            setText(e.target.value)
            setActive(0)
            setOpen(true)
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault()
              if (!open) {
                setOpen(true)
                setActive(Math.max(0, shown.findIndex((o) => o.value === value)))
                return
              }
              const n = (act + (e.key === 'ArrowDown' ? 1 : -1) + count) % count
              setActive(n)
              document.getElementById(optId(n))?.scrollIntoView({ block: 'nearest' })
            } else if (e.key === 'Enter' && open) {
              e.preventDefault()
              choose(act)
            } else if (e.key === 'Escape' && open) {
              e.preventDefault()
              e.stopPropagation()
              close()
            } else if (e.key === 'Tab') close()
          }}
        />
        {focused && display && (
          <button
            type="button"
            className="ppx"
            aria-label="Clear the search"
            // Keeps focus in the box (a mousedown would blur it first).
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              setText('')
              setActive(0)
              setOpen(true)
              input.current?.focus()
            }}
          >
            &times;
          </button>
        )}
      </div>
      <p className="hint pphelp" id={helpId}>
        {PLACE_HELP}
      </p>
      {open && (
        <div className="pplist" id={listId} role="listbox" aria-label="Subdivision or area" onMouseDown={(e) => e.preventDefault()}>
          {byGroup.map((g) => (
            <div role="group" key={g.key} aria-labelledby={`${uid}-g${g.key}`}>
              <div className="ppgroup" id={`${uid}-g${g.key}`} role="presentation">
                {titled(g.key)}
              </div>
              {g.opts.map(({ o, i }) => (
                <div
                  key={o.value}
                  id={optId(i)}
                  role="option"
                  aria-selected={o.value === value}
                  className={'ppopt' + (i === act ? ' act' : '') + (o.value === value ? ' on' : '')}
                  onMouseEnter={() => setActive(i)}
                  onClick={() => choose(i)}
                >
                  <span className="ppname">{o.name}</span>
                  {o.sub && <span className="ppsub">{o.sub}</span>}
                </div>
              ))}
            </div>
          ))}
          {!shown.length && q && <div className="ppnone">No subdivision or area matches “{q}”.</div>}
          <div
            id={optId(shown.length)}
            role="option"
            aria-selected={false}
            className={'ppopt ppadd' + (act === shown.length ? ' act' : '')}
            onMouseEnter={() => setActive(shown.length)}
            onClick={() => choose(shown.length)}
          >
            {addLabel}
          </div>
        </div>
      )}
    </div>
  )
})
