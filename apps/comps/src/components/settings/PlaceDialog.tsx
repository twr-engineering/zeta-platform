'use client'

import { useEffect, useState } from 'react'

import { InfoButton } from '@/components/Tips'
import { pinText } from '@/lib/format'
import type { LocationJSON } from '@/lib/data'
import { plural } from '@/lib/settings'
import { useData } from '@/lib/store'

import { defaultCity, livePhases, type PlaceDraft } from './placeDraft'
import { SettingsDialog } from './SettingsDialog'

export type { PlaceDraft } from './placeDraft'

/**
 * Add or edit a subdivision or area (v2 PRD part 06f §5). City from the cities in forms (plus
 * the place's own city when editing); barangay from that city's PSGC list for a Subdivision,
 * "Picked on each listing" for an Area. Phases: one per line on Add; on Edit each saved phase is
 * a row that can be renamed or removed, with "Add more, one per line" under them (§5.1).
 */
export function PlaceDialog({
  open,
  editing,
  error,
  busy,
  onClose,
  onSubmit,
  onInput,
  initialCenter,
  initialName,
  nearestCityId,
  subOverride,
  focusPhases,
}: {
  open: boolean
  editing: LocationJSON | null
  error: string
  busy: boolean
  onClose: () => void
  onSubmit: (d: PlaceDraft) => void
  onInput: () => void
  /** Opened from a form with a valid pin: the center starts at the pin. */
  initialCenter?: string
  initialName?: string
  /** Opened from a form with a pin: the nearest place's city is picked. */
  nearestCityId?: number | null
  subOverride?: string
  /** Opened from the listing form's "Add them": the cursor starts in the phases box (06b §5). */
  focusPhases?: boolean
}) {
  const cities = useData((x) => x.cities)
  useEffect(() => {
    if (!open || !focusPhases) return
    const t = setTimeout(() => document.getElementById('nlPhases')?.focus(), 50)
    return () => clearTimeout(t)
  }, [open, focusPhases])
  // Mounted fresh for each opening (keyed by the caller), so the draft starts from the row.
  const [d, setD] = useState<PlaceDraft>(() =>
    editing
      ? {
          name: editing.name,
          kind: editing.kind,
          center: pinText(editing.lat, editing.lng),
          cityId: String(editing.cityId),
          barangayId: editing.barangayId === null ? '' : String(editing.barangayId),
          phasesText: '',
          renames: {},
          removed: [],
        }
      : {
          name: initialName ?? '',
          kind: 'Subdivision',
          center: initialCenter ?? '',
          cityId: defaultCity(cities, nearestCityId ?? null),
          barangayId: '',
          phasesText: '',
          renames: {},
          removed: [],
        },
  )
  const set = (patch: Partial<PlaceDraft>) => setD((x) => ({ ...x, ...patch }))

  const cityChoices = cities.filter((c) => c.inForms || c.id === editing?.cityId)
  const city = cities.find((c) => String(c.id) === d.cityId)
  const saved = livePhases(editing).filter((p) => !d.removed.includes(p.id))

  const n = editing?.dealCount ?? 0
  const sub = subOverride
    ? subOverride
    : editing
      ? n
        ? `Renaming also updates its ${plural(n, 'closed deal')}.`
        : 'No closed deals use it yet.'
      : 'It will show up in the add form, the filters and the pin suggestion.'

  return (
    <SettingsDialog
      open={open}
      labelId="locDlgT"
      title={editing ? `Edit ${editing.name}` : 'Add a subdivision or area'}
      sub={sub}
      error={error}
      busy={busy}
      submitLabel={editing ? 'Save changes' : 'Add subdivision or area'}
      onClose={onClose}
      onSubmit={() => onSubmit(d)}
      onInput={onInput}
    >
      <label className="f" htmlFor="nlName">
        Name
        <input
          type="text"
          id="nlName"
          name="name"
          maxLength={60}
          placeholder="Such as Alegria Hills"
          autoComplete="off"
          value={d.name}
          onChange={(e) => set({ name: e.target.value })}
        />
      </label>
      <fieldset className="choices">
        <legend className="lt">
          Kind <InfoButton tip="kind" />
        </legend>
        <label className="choice">
          <input type="radio" name="nlKind" value="Subdivision" checked={d.kind === 'Subdivision'} onChange={() => set({ kind: 'Subdivision' })} />
          <span>
            <strong>Subdivision or project</strong>
            <span className="desc">A registered subdivision, village or condo project, like Xavier Estates or Centrio.</span>
          </span>
        </label>
        <label className="choice">
          <input type="radio" name="nlKind" value="Zone" checked={d.kind === 'Zone'} onChange={() => set({ kind: 'Zone', barangayId: '' })} />
          <span>
            <strong>Area outside subdivisions</strong>
            <span className="desc">
              A road or part of town with lots that are not in any subdivision, like the uptown main road. Lots here need frontage and an exact pin.
            </span>
          </span>
        </label>
      </fieldset>
      <div className="frow2">
        <label className="f" htmlFor="nlCity">
          City
          <select id="nlCity" name="city" value={d.cityId} onChange={(e) => set({ cityId: e.target.value, barangayId: '' })}>
            {!city && <option value="">Choose the city</option>}
            {cityChoices.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <label className="f" htmlFor="nlBrgy">
          <span className="lt">
            Barangay <InfoButton tip="brgy" />
          </span>
          {d.kind === 'Zone' ? (
            <select id="nlBrgy" name="barangay" disabled value="">
              <option value="">Picked on each listing</option>
            </select>
          ) : (
            <select id="nlBrgy" name="barangay" value={d.barangayId} onChange={(e) => set({ barangayId: e.target.value })}>
              <option value="">Choose a barangay</option>
              {(city?.barangays ?? []).map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          )}
        </label>
      </div>
      {saved.length > 0 ? (
        <fieldset className="choices phases">
          <legend className="lt">
            Phases or towers, optional <InfoButton tip="phase" />
          </legend>
          {saved.map((p) => (
            <div className="phrow" key={p.id}>
              <input
                type="text"
                aria-label={`Phase or tower name, ${p.name}`}
                autoComplete="off"
                value={d.renames[p.id] ?? p.name}
                onChange={(e) => set({ renames: { ...d.renames, [p.id]: e.target.value } })}
              />
              <button type="button" className="link" aria-label={`Remove ${p.name}`} onClick={() => set({ removed: [...d.removed, p.id] })}>
                Remove
              </button>
            </div>
          ))}
          <label className="f" htmlFor="nlPhases">
            Add more, one per line
            <textarea id="nlPhases" name="phases" rows={2} maxLength={600} placeholder="One per line, such as Phase 1A" value={d.phasesText} onChange={(e) => set({ phasesText: e.target.value })} />
          </label>
        </fieldset>
      ) : (
        <label className="f" htmlFor="nlPhases">
          <span className="lt">
            Phases or towers, optional <InfoButton tip="phase" />
          </span>
          <textarea id="nlPhases" name="phases" rows={3} maxLength={600} placeholder="One per line, such as Phase 1A" value={d.phasesText} onChange={(e) => set({ phasesText: e.target.value })} />
        </label>
      )}
      <label className="f" htmlFor="nlPin">
        <span className="lt">
          Map center (latitude, longitude) <InfoButton tip="mapcenter" />
        </span>
        <input
          type="text"
          className="mono"
          id="nlPin"
          name="center"
          placeholder="Such as 8.47000, 124.65000"
          autoComplete="off"
          value={d.center}
          onChange={(e) => set({ center: e.target.value })}
        />
      </label>
      <p className="hint">Copy it from Google Maps by right-clicking the middle of the area.</p>
    </SettingsDialog>
  )
}
