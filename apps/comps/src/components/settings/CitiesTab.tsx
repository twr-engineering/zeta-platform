'use client'

import { useId, useMemo, useRef, useState } from 'react'

import { InfoButton } from '@/components/Tips'
import type { CityJSON, CityListJSON, LocationJSON } from '@/lib/data'
import { SETTINGS_COPY } from '@/lib/settings'
import { api, type ApiResult } from '@/lib/store'

type Save = <T>(call: () => Promise<ApiResult<T>>, message: (data: T) => string, inDialog: boolean) => Promise<void>

const countCell = (n: number, word: string) => (
  <>
    {n}
    <span className="nar"> {word}</span>
  </>
)

/**
 * Settings, Cities tab (v2 PRD part 06f §7): the cities in forms, used for comps or holding a
 * place, with the two switches, and "Add a city" (a search over every PSGC city and municipality
 * not listed yet; picking one turns "In forms" on).
 */
export function CitiesTab({ cities, locations, save, setErr }: { cities: CityJSON[]; locations: LocationJSON[]; save: Save; setErr: (m: string) => void }) {
  const placesIn = (id: number) => locations.filter((l) => l.cityId === id).length

  const toggle = (c: CityJSON, key: 'inForms' | 'usedForComps') => {
    const on = !c[key]
    if (key === 'usedForComps' && !on && !cities.some((x) => x.id !== c.id && x.usedForComps)) return setErr(SETTINGS_COPY.lastComps)
    // Hiding a comps city also turns its comps off (comps needs it in forms).
    if (key === 'inForms' && !on && c.usedForComps && !cities.some((x) => x.id !== c.id && x.usedForComps)) return setErr(SETTINGS_COPY.lastComps)
    void save(
      () => api(`/api/cities/${c.id}`, 'PATCH', { version: c.version, changes: { [key]: on } }),
      () =>
        key === 'inForms'
          ? `${c.name} ${on ? 'shown in forms' : 'hidden from forms'}`
          : on
            ? `${c.name} is now used for comps`
            : `${c.name} no longer used for comps`,
      false,
    )
  }

  return (
    <section className="card" id="setCityCard" role="tabpanel" aria-labelledby="stCities">
      <div className="panelhead">
        <p className="muted" style={{ fontSize: 13 }}>
          Cities and barangays come from the official PSGC list of the Philippine Statistics Authority.
        </p>
      </div>
      <AddCity listed={cities} save={save} />
      <div className="scroll">
        <table className="settable tstack">
          <thead>
            <tr>
              <th>City</th>
              <th>Region</th>
              <th className="r">Barangays</th>
              <th className="r">Places</th>
              <th className="r">Listings</th>
              <th>In forms</th>
              <th>
                Used for comps <InfoButton tip="usecomps" />
              </th>
            </tr>
          </thead>
          <tbody>
            {cities.map((c) => (
              <tr key={c.id} className={c.inForms ? undefined : 'low'}>
                <td className="s-name">
                  <strong>{c.name}</strong>
                </td>
                <td className="s-kind">{c.region}</td>
                <td className="r num s-n">{countCell(c.barangays.length, 'barangays')}</td>
                <td className="r num s-n">{countCell(placesIn(c.id), 'places')}</td>
                <td className="r num s-n">{countCell(0, 'listings')}</td>
                <td className="s-stat">
                  <button type="button" className={`pill switch ${c.inForms ? 'on' : 'off'}`} aria-pressed={c.inForms} aria-label={`Show ${c.name} in forms`} onClick={() => toggle(c, 'inForms')}>
                    {c.inForms ? 'Shown' : 'Hidden'}
                  </button>
                </td>
                <td className="s-stat">
                  <button
                    type="button"
                    className={`pill switch ${c.usedForComps ? 'on' : 'off'}`}
                    aria-pressed={c.usedForComps}
                    aria-label={`Use ${c.name} for comps`}
                    onClick={() => toggle(c, 'usedForComps')}
                  >
                    {c.usedForComps ? 'On' : 'Off'}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}

/** "Add a city": a combobox over every PSGC city and municipality not yet listed. */
function AddCity({ listed, save }: { listed: CityJSON[]; save: Save }) {
  const [all, setAll] = useState<CityListJSON[] | null>(null)
  const [q, setQ] = useState('')
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const loading = useRef(false)
  const listId = useId()

  const loadAll = async () => {
    if (all || loading.current) return
    loading.current = true
    const r = await api<{ cities: CityListJSON[] }>('/api/cities?all=1', 'GET')
    loading.current = false
    if (r.ok) setAll(r.data.cities)
  }

  const matches = useMemo(() => {
    const t = q.trim().toLowerCase()
    if (!t || !all) return []
    const shown = new Set(listed.filter((c) => c.inForms).map((c) => c.id))
    return all
      .filter((c) => !shown.has(c.id) && `${c.name} ${c.province ?? ''}`.toLowerCase().includes(t))
      .sort((a, b) => Number(!a.name.toLowerCase().startsWith(t)) - Number(!b.name.toLowerCase().startsWith(t)) || a.name.localeCompare(b.name))
      .slice(0, 8)
  }, [q, all, listed])

  const pick = (c: CityListJSON) => {
    setQ('')
    setOpen(false)
    // The listed copy is fresher when the city is already in the table (comps or a place in it).
    const version = listed.find((x) => x.id === c.id)?.version ?? c.version
    void save(
      () => api(`/api/cities/${c.id}`, 'PATCH', { version, changes: { inForms: true } }),
      () => `${c.name} shown in forms`,
      false,
    )
  }

  const expanded = open && matches.length > 0
  return (
    <div className="citysearch">
      <label className="f" htmlFor="citySearch">
        Add a city
        <input
          id="citySearch"
          type="text"
          role="combobox"
          aria-expanded={expanded}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={expanded ? `${listId}-${active}` : undefined}
          autoComplete="off"
          placeholder="Type a city or municipality"
          value={q}
          onFocus={() => void loadAll()}
          onChange={(e) => {
            setQ(e.target.value)
            setActive(0)
            setOpen(true)
          }}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              e.preventDefault()
              setOpen(true)
              setActive((i) => Math.min(i + 1, matches.length - 1))
            } else if (e.key === 'ArrowUp') {
              e.preventDefault()
              setActive((i) => Math.max(i - 1, 0))
            } else if (e.key === 'Enter' && expanded) {
              e.preventDefault()
              pick(matches[active])
            } else if (e.key === 'Escape') setOpen(false)
          }}
        />
      </label>
      {expanded && (
        <ul id={listId} role="listbox" aria-label="Cities and municipalities">
          {matches.map((c, i) => (
            <li
              key={c.id}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => {
                e.preventDefault()
                pick(c)
              }}
            >
              {c.name} <span className="muted">{[c.province, c.region].filter(Boolean).join(', ')}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
