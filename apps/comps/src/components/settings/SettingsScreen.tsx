'use client'

import { useCallback, useEffect, useRef, useState } from 'react'

import { useConfirm } from '@/components/Confirm'
import { Icon } from '@/components/Icon'
import { TypeIcon } from '@/components/TypeIcon'
import { LoadError, TableSkeleton } from '@/components/LoadState'
import { InfoButton } from '@/components/Tips'
import { useToast } from '@/components/Toast'
import type { LocationJSON, TypeJSON } from '@/lib/data'
import { CATEGORIES, FORM_NAME, SETTINGS_COPY, checkPlace, checkType, cleanName, defaultIcon, savedToast } from '@/lib/settings'
import { api, useData, type ApiResult } from '@/lib/store'

import { CitiesTab } from './CitiesTab'
import { PlaceDialog, type PlaceDraft } from './PlaceDialog'
import { placeBody, placeInput } from './placeDraft'
import { RowMenu, type RowMenuTarget } from './RowMenu'
import { TypeDialog, type TypeDraft } from './TypeDialog'

type Tab = 'locs' | 'types' | 'cities'
const TABS: Tab[] = ['locs', 'types', 'cities']
const TAB_IDS: Record<Tab, [string, string, string]> = {
  locs: ['stLocs', 'setLocCard', 'Subdivisions and areas'],
  types: ['stTypes', 'setTypeCard', 'Property types'],
  cities: ['stCities', 'setCityCard', 'Cities'],
}
type Dlg = { kind: 'loc'; editing: LocationJSON | null } | { kind: 'type'; editing: TypeJSON | null } | null

const countCell = (n: number, word: 'deal' | 'listing') => (
  <>
    {n}
    <span className="nar">
      {' '}
      {word}
      {n === 1 ? '' : 's'}
    </span>
  </>
)

const StatusPill = ({ hidden }: { hidden: boolean }) => <span className={`pill status ${hidden ? 'off' : 'on'}`}>{hidden ? 'Hidden' : 'Shown'}</span>

/** Settings (v2 PRD part 06f): places, property types and cities, with every rule of §2 to §7. */
export function SettingsScreen({ initialTab }: { initialTab: Tab }) {
  const { status, cities, locations, types, refresh } = useData()
  const toast = useToast()
  const confirm = useConfirm()
  const [tab, setTabState] = useState<Tab>(initialTab)
  const [err, setErr] = useState('')
  const [dlg, setDlg] = useState<Dlg>(null)
  const [dlgErr, setDlgErr] = useState('')
  const [menu, setMenu] = useState<RowMenuTarget | null>(null)
  const [busy, setBusy] = useState(false)
  const [dlgSeq, setDlgSeq] = useState(0)
  const saving = useRef(false)
  const banner = useRef<HTMLDivElement>(null)
  // A refusal from a row far down the list: bring the banner into view, or it looks like nothing happened (issue #80).
  useEffect(() => {
    if (err) banner.current?.scrollIntoView({ block: 'center' })
  }, [err])
  const tabRefs = { locs: useRef<HTMLButtonElement>(null), types: useRef<HTMLButtonElement>(null), cities: useRef<HTMLButtonElement>(null) }

  const setTab = (t: Tab, focus = false) => {
    setTabState(t)
    setErr('')
    window.history.replaceState(null, '', t === 'locs' ? '/settings' : `/settings?tab=${t}`)
    if (focus) tabRefs[t].current?.focus()
  }

  /**
   * One Settings save at a time (§7.5.4): starting one clears the banner; while it runs other
   * saves are ignored and the dialog's submit is disabled. Errors go to the open dialog's box,
   * or the banner. 409/422 carry the exact copy; anything else is the generic message.
   */
  const save = async <T,>(call: () => Promise<ApiResult<T>>, message: (data: T) => string, inDialog: boolean) => {
    if (saving.current) return
    saving.current = true
    setBusy(true)
    setErr('')
    const r = await call()
    if (r.ok) {
      useData.getState().applySettingsRow(r.data)
      toast(message(r.data))
      if (inDialog) setDlg(null)
      // The saved row is already on screen: the next action need not wait for the full reload,
      // which brings the counts and anything else that changed (v2 M9 pass).
      void refresh()
    } else {
      const msg = (r.status === 409 || r.status === 422) && r.message ? r.message : SETTINGS_COPY.saveFailed
      if (inDialog) setDlgErr(msg)
      else setErr(msg)
    }
    saving.current = false
    setBusy(false)
  }

  const openDlg = (d: NonNullable<Dlg>) => {
    setDlgErr('')
    setDlgSeq((n) => n + 1)
    setDlg(d)
  }

  const closeMenu = useCallback((focusBack: boolean) => {
    setMenu((m) => {
      if (m) {
        m.button.setAttribute('aria-expanded', 'false')
        if (focusBack && m.button.isConnected) m.button.focus()
      }
      return null
    })
  }, [])

  const openMenu = (t: Omit<RowMenuTarget, 'button'>, button: HTMLButtonElement) => {
    if (menu?.button === button) return closeMenu(true)
    if (menu) menu.button.setAttribute('aria-expanded', 'false')
    button.setAttribute('aria-expanded', 'true')
    setMenu({ ...t, button })
  }

  const toggleHidden = (kind: 'loc' | 'type', id: number) => {
    const list: (LocationJSON | TypeJSON)[] = kind === 'loc' ? locations : types
    const item = list.find((x) => x.id === id)!
    if (!item.hidden && list.filter((x) => !x.hidden).length <= 1)
      return setErr(kind === 'loc' ? SETTINGS_COPY.lastShownPlace : SETTINGS_COPY.lastShownType)
    const hidden = !item.hidden
    void save(
      () => api(`/api/${kind === 'loc' ? 'places' : 'types'}/${id}`, 'PATCH', { version: item.version, changes: { hidden } }),
      () => `${item.name} ${hidden ? 'hidden from the add form' : 'shown in the add form'}`,
      false,
    )
  }

  const askDelete = (kind: 'loc' | 'type', id: number) => {
    const list: (LocationJSON | TypeJSON)[] = kind === 'loc' ? locations : types
    const item = list.find((x) => x.id === id)!
    if (list.length <= 1) return setErr(kind === 'loc' ? SETTINGS_COPY.lastPlace : SETTINGS_COPY.lastType)
    confirm(`Delete ${item.name}?`, 'It will be removed from the list for everyone. No closed deals use it. This cannot be undone.', 'Delete', () => {
      if (!list.some((x) => x.id !== id && !x.hidden)) return setErr(SETTINGS_COPY.noneShownLeft)
      void save(() => api(`/api/${kind === 'loc' ? 'places' : 'types'}/${id}`, 'DELETE'), () => `${item.name} deleted`, false)
    })
  }

  const submitPlace = (d: PlaceDraft) => {
    if (dlg?.kind !== 'loc' || saving.current) return
    const editing = dlg.editing
    const fail = checkPlace(placeInput(d), locations, editing?.id)
    if (fail) return setDlgErr(fail.message)
    const name = cleanName(d.name)
    const body = placeBody(d, editing)
    void save(
      () => (editing ? api(`/api/places/${editing.id}`, 'PATCH', body) : api('/api/places', 'POST', body)),
      () => savedToast(editing ? editing.name : null, name),
      true,
    )
  }

  const submitType = (d: TypeDraft, locked: boolean) => {
    if (dlg?.kind !== 'type' || saving.current) return
    const editing = dlg.editing
    const fail = checkType(d, types, editing?.id)
    if (fail) return setDlgErr(fail.message)
    const name = cleanName(d.name)
    // The icon is saved only when picked by hand; otherwise it stays null and follows the category and form.
    const changes = { name, category: d.category, icon: d.icon, ...(locked ? {} : { form: d.form }) }
    void save(
      () => (editing ? api(`/api/types/${editing.id}`, 'PATCH', { version: editing.version, changes }) : api('/api/types', 'POST', { ...changes, form: d.form })),
      () => savedToast(editing ? editing.name : null, name),
      true,
    )
  }

  const rowProps = (onEdit: () => void, name: string, hidden: boolean) => ({
    className: `clickable${hidden ? ' low' : ''}`,
    tabIndex: 0,
    title: `Edit ${name}`,
    onClick: (e: React.MouseEvent) => {
      if (!(e.target as Element).closest('.kebab')) onEdit()
    },
    onKeyDown: (e: React.KeyboardEvent) => {
      if (e.target === e.currentTarget && e.key === 'Enter') {
        e.preventDefault()
        onEdit()
      }
    },
  })

  const kebab = (t: Omit<RowMenuTarget, 'button'>) => (
    <button
      type="button"
      className="kebab"
      aria-haspopup="menu"
      aria-expanded="false"
      aria-label={`More actions for ${t.name}`}
      title="More actions"
      onClick={(e) => {
        e.stopPropagation()
        openMenu(t, e.currentTarget)
      }}
    >
      <Icon name="kebab" />
    </button>
  )

  // Places by city (Settings order of cities), then as saved (v2 part 06f §2).
  const cityOrder = new Map(cities.map((c, i) => [c.id, i]))
  const cityName = new Map(cities.map((c) => [c.id, c.name]))
  const brgyName = new Map(cities.flatMap((c) => c.barangays.map((b) => [b.id, b.name] as const)))
  const livePhaseCount = (l: LocationJSON) => l.phases.filter((p) => !p.removed).length
  const sortedPlaces = [...locations].sort((a, b) => (cityOrder.get(a.cityId) ?? 1e9) - (cityOrder.get(b.cityId) ?? 1e9) || a.sortOrder - b.sortOrder)
  const sortedTypes = [...types].sort((a, b) => CATEGORIES.indexOf(a.category) - CATEGORIES.indexOf(b.category) || a.sortOrder - b.sortOrder)
  const ready = status === 'ready'

  if (status === 'error') return <LoadError />

  return (
    <>
      <div
        className="subtabs"
        role="tablist"
        aria-label="Settings sections"
        onKeyDown={(e) => {
          if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return
          e.preventDefault()
          const i = TABS.indexOf(tab)
          setTab(TABS[(i + (e.key === 'ArrowRight' ? 1 : TABS.length - 1)) % TABS.length], true)
        }}
      >
        {TABS.map((t) => (
          <button
            key={t}
            ref={tabRefs[t]}
            type="button"
            className="subtab"
            role="tab"
            id={TAB_IDS[t][0]}
            aria-selected={tab === t}
            aria-controls={TAB_IDS[t][1]}
            tabIndex={tab === t ? 0 : -1}
            onClick={() => setTab(t)}
          >
            {TAB_IDS[t][2]} <span className="cnt">{ready ? (t === 'locs' ? locations.length : t === 'types' ? types.length : cities.filter((c) => c.inForms).length) : ''}</span>
          </button>
        ))}
      </div>
      <div className="err" role="alert" ref={banner} hidden={!err}>
        {err}
      </div>

      {tab === 'locs' ? (
        <section className="card" id="setLocCard" role="tabpanel" aria-labelledby="stLocs">
          <div className="panelhead">
            <p className="muted" style={{ fontSize: 13 }}>
              Hide one to take it off the add form. Its closed deals stay.
            </p>
            <button type="button" className="btn primary" disabled={!ready} onClick={() => openDlg({ kind: 'loc', editing: null })}>
              + Add subdivision or area
            </button>
          </div>
          {ready ? (
            <div className="scroll">
              <table className="settable tstack">
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>
                      Kind <InfoButton tip="kind" />
                    </th>
                    <th className="s-city">City</th>
                    <th className="s-brgy">
                      Barangay <InfoButton tip="brgy" />
                    </th>
                    <th className="r">Closed deals</th>
                    <th className="r">Listings</th>
                    <th>
                      Status <InfoButton tip="status" />
                    </th>
                    <th className="r">
                      <span className="srl">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {sortedPlaces.map((l) => (
                    <tr key={l.id} {...rowProps(() => openDlg({ kind: 'loc', editing: l }), l.name, l.hidden)}>
                      <td className="s-name">
                        <strong>{l.name}</strong>
                      </td>
                      <td className="s-kind">{l.kind === 'Zone' ? 'Area' : 'Subdivision'}</td>
                      <td className="s-city">{cityName.get(l.cityId) ?? ''}</td>
                      <td className="s-brgy">
                        {l.kind === 'Zone' ? <span className="muted">Picked on each listing</span> : l.barangayId === null ? 'Not set' : (brgyName.get(l.barangayId) ?? 'Not set')}
                        {livePhaseCount(l) > 0 && <span className="nar"> · {livePhaseCount(l)} phases</span>}
                      </td>
                      <td className="r num s-n">{countCell(l.dealCount, 'deal')}</td>
                      <td className="r num s-n">{countCell(l.listingCount, 'listing')}</td>
                      <td className="s-stat">
                        <StatusPill hidden={l.hidden} />
                      </td>
                      <td className="r s-act">{kebab({ kind: 'loc', id: l.id, name: l.name, hidden: l.hidden, usedCount: l.dealCount + l.listingCount, binCount: l.binCount })}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <TableSkeleton />
          )}
        </section>
      ) : tab === 'cities' ? (
        ready ? (
          <CitiesTab cities={cities} locations={locations} save={save} setErr={setErr} />
        ) : (
          <section className="card" id="setCityCard" role="tabpanel" aria-labelledby="stCities">
            <TableSkeleton />
          </section>
        )
      ) : (
        <section className="card" id="setTypeCard" role="tabpanel" aria-labelledby="stTypes">
          <div className="panelhead">
            <p className="muted" style={{ fontSize: 13 }}>
              Each type is priced like a lot, a house or a condo unit.
            </p>
            <button type="button" className="btn primary" disabled={!ready} onClick={() => openDlg({ kind: 'type', editing: null })}>
              + Add property type
            </button>
          </div>
          {ready ? (
            <div className="scroll">
              <table className="settable tstack">
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>
                      Category <InfoButton tip="category" />
                    </th>
                    <th>
                      Priced per sqm of <InfoButton tip="pricedby" />
                    </th>
                    <th className="r">Closed deals</th>
                    <th>
                      Status <InfoButton tip="status" />
                    </th>
                    <th className="r">
                      <span className="srl">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {sortedTypes.map((t) => (
                    <tr key={t.id} {...rowProps(() => openDlg({ kind: 'type', editing: t }), t.name, t.hidden)}>
                      <td className="s-name">
                        <TypeIcon icon={t.icon ?? defaultIcon(t.category, t.form)} className="ticon" />
                        <strong>{t.name}</strong>
                      </td>
                      <td className="s-kind">{t.category}</td>
                      <td className="s-form">{FORM_NAME[t.form]}</td>
                      <td className="r num s-n">{countCell(t.dealCount, 'deal')}</td>
                      <td className="s-stat">
                        <StatusPill hidden={t.hidden} />
                      </td>
                      <td className="r s-act">{kebab({ kind: 'type', id: t.id, name: t.name, hidden: t.hidden, usedCount: t.dealCount + t.listingCount, binCount: t.binCount })}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <TableSkeleton />
          )}
        </section>
      )}

      {menu && (
        <RowMenu
          target={menu}
          onClose={closeMenu}
          onEdit={() => {
            closeMenu(false)
            if (menu.kind === 'loc') openDlg({ kind: 'loc', editing: locations.find((l) => l.id === menu.id) ?? null })
            else openDlg({ kind: 'type', editing: types.find((t) => t.id === menu.id) ?? null })
          }}
          onToggle={() => {
            // Back to the row's "⋯", so a keyboard user keeps their place.
            closeMenu(true)
            toggleHidden(menu.kind, menu.id)
          }}
          onDelete={() => {
            closeMenu(false)
            askDelete(menu.kind, menu.id)
          }}
        />
      )}

      <PlaceDialog
        key={`loc-${dlgSeq}`}
        open={dlg?.kind === 'loc'}
        editing={dlg?.kind === 'loc' ? dlg.editing : null}
        error={dlgErr}
        busy={busy}
        onClose={() => setDlg(null)}
        onSubmit={submitPlace}
        onInput={() => setDlgErr('')}
      />
      <TypeDialog
        key={`type-${dlgSeq}`}
        open={dlg?.kind === 'type'}
        editing={dlg?.kind === 'type' ? dlg.editing : null}
        error={dlgErr}
        busy={busy}
        onClose={() => setDlg(null)}
        onSubmit={submitType}
        onInput={() => setDlgErr('')}
      />
    </>
  )
}
