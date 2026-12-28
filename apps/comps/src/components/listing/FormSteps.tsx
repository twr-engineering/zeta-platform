'use client'

import { useEffect, useMemo, useRef, useState, type Dispatch, type KeyboardEvent, type ReactNode, type SetStateAction } from 'react'

import { DateField } from '@/components/DateField'
import { Icon, type IconName } from '@/components/Icon'
import { PesoInput } from '@/components/PesoInput'
import { PlacePicker } from '@/components/PlacePicker'
import { PinMap, type LatLng, type PinViewStore } from '@/components/map/PinMap'
import { PlaceDialog, type PlaceDraft } from '@/components/settings/PlaceDialog'
import { placeBody } from '@/components/settings/placeDraft'
import { SegButtons } from '@/components/SegButtons'
import { InfoButton } from '@/components/Tips'
import { TypeIcon } from '@/components/TypeIcon'
import type { CityJSON, LocationJSON, TypeJSON } from '@/lib/data'
import type { ListingJSON } from '@/lib/data-listings'
import { COND_OPTS, FURN_OPTS, propertyKey, type TypeInfo } from '@/lib/deals'
import { fmtDate, pinText } from '@/lib/format'
import {
  COUNTRIES,
  commHint,
  importGaps,
  leakOf,
  leakReminders,
  listingDuplicates,
  priceGuide,
  socParse,
  titleIdea,
  webWord,
  type Platform,
  type WebMove,
} from '@/lib/listings'
import {
  COUNTERS,
  counterCanDown,
  counterCanUp,
  counterStep,
  counterText,
  detailsLabel,
  dupWords,
  fits,
  phaseHint,
  stepNoteItems,
  suggestPlace,
  typeTiles,
  type CounterKey,
  type LForm,
  type Need,
  type Step,
} from '@/lib/listings/form'
import { roomFacts, sizeFacts } from '@/lib/listings/view'
import { parsePin, pinOk, defaultIcon } from '@/lib/settings'
import { metres } from '@/lib/stats'
import { api, useCompsDeals, useData } from '@/lib/store'
import { NeedList } from '@/components/listings/NeedList'

import type { FilesState } from '@/lib/listings/formFiles'

import { DocsField, PhotosField } from './FormFiles'
import type { FormErr } from './ListingForm'
import { PhoneInput } from './PhoneInput'
import { SocialField } from './SocialField'
import { WebPreview } from './WebPreview'

type Props = {
  step: Step
  f: LForm
  set: (p: Partial<LForm>) => void
  err: FormErr
  setErr: (e: FormErr) => void
  saved: ListingJSON | null
  type: TypeJSON | null
  info: TypeInfo
  place: LocationJSON | null
  published: boolean
  /** Left before without finishing, or an edit: the step may show what publishing needs (06b §10.1). */
  left: boolean
  needs: Need[]
  goStep: (n: Step, focusQ?: boolean) => void
  focusField: (field: string | null, st: Step) => void
  onNext: () => void
  cities: CityJSON[]
  files: FilesState
  setFiles: Dispatch<SetStateAction<FilesState>>
  /** Where the pick map was moved to, kept between steps (CR-01). */
  mapView: PinViewStore
  webMove: WebMove
  /** Sold, leased or off the market: not on the website. */
  past: boolean
}

const CDO = 'Cagayan de Oro City'

/** The step cards (06b §4 to §10). */
export function FormSteps(p: Props) {
  const { step } = p
  return (
    <section className="card lfcard" aria-labelledby={`lfq-${step}`}>
      {step === 1 && <Step1 {...p} />}
      {step === 2 && <Step2 {...p} />}
      {step === 3 && <Step3 {...p} />}
      {step === 4 && <Step4 {...p} />}
      {step === 5 && <Step5 {...p} />}
      {step === 6 && <Step6 {...p} />}
      {step === 7 && <Step7 {...p} />}
    </section>
  )
}

// ---------- shared parts ----------

function Head({ n, q, line, p, extra }: { n: Step; q: string; line: string; p: Props; extra?: ReactNode }) {
  const own = p.needs.filter((x) => x.step === n)
  return (
    <div className="lfhead">
      <span className="lfnum">{n === 7 ? 'Last step' : `Step ${n} of 6`}</span>
      <h2 id={`lfq-${n}`} tabIndex={-1}>
        {q}
        {extra}
      </h2>
      <p className="muted">{line}</p>
      {n !== 7 && p.left && own.length > 0 && <NeedNote needs={own} p={p} />}
    </div>
  )
}

/** "To publish, add {item}, {item} and {item}. You can also save a draft and finish later." */
function NeedNote({ needs, p }: { needs: Need[]; p: Props }) {
  const words = stepNoteItems(needs)
  return (
    <p className="lfsneed" role="note">
      <Icon name="info" />
      <span>
        To publish, {needs[0].verb === 'Fix' ? '' : 'add '}
        {needs.map((n, i) => (
          <span key={n.field}>
            <button type="button" className="link" onClick={() => p.focusField(n.field, n.step)}>
              {words[i]}
            </button>
            {i < needs.length - 2 ? ', ' : i === needs.length - 2 ? ' and ' : ''}
          </span>
        ))}
        .{p.published ? '' : ' You can also save a draft and finish later.'}
      </span>
    </p>
  )
}

function Err({ field, p }: { field: string; p: Props }) {
  if (p.err?.field !== field) return null
  return (
    <span className="ferr" id={`lfe-${field}`}>
      {p.err.message}
    </span>
  )
}
const errAttrs = (field: string, p: Props) => (p.err?.field === field ? { 'aria-invalid': true as const, 'aria-describedby': `lfe-${field}` } : {})
const onEnterNext = (p: Props) => (e: KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
  if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
    e.preventDefault()
    p.onNext()
  }
}

function Lab({ htmlFor, id, children, tip }: { htmlFor?: string; id?: string; children: ReactNode; tip?: Parameters<typeof InfoButton>[0]['tip'] }) {
  return (
    <span className="lflab">
      {htmlFor ? (
        <label htmlFor={htmlFor} id={id}>
          {children}
        </label>
      ) : (
        <span id={id}>{children}</span>
      )}
      {tip && <InfoButton tip={tip} />}
    </span>
  )
}

// ---------- step 1 ----------

function Step1(p: Props) {
  const types = useData((s) => s.types)
  const { tiles, more } = typeTiles(types, p.f.typeId)
  const [open, setOpen] = useState(false)
  const shown = open ? [...tiles, ...more] : tiles
  const refs = useRef<(HTMLButtonElement | null)[]>([])
  const pick = (t: TypeJSON) => {
    const condo = t.form === 'condo'
    p.set({ typeId: t.id, ...(p.f.beds === 0 && !condo ? { beds: null } : {}) })
  }
  const onKey = (e: KeyboardEvent, i: number) => {
    const d = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0
    if (!d) return
    e.preventDefault()
    const j = (i + d + shown.length) % shown.length
    pick(shown[j])
    refs.current[j]?.focus()
  }
  return (
    <>
      <Head n={1} q="What are you listing?" line="Pick one. It decides which details come next." p={p} />
      <div className="lffield">
        <Lab id="lfModeL" tip="saletype">
          For sale or for rent
        </Lab>
        <SegButtons
          className="segb lfseg"
          labelledBy="lfModeL"
          options={[
            ['Sale', 'For sale (resale)'],
            ['Rent', 'For rent'],
          ]}
          value={p.f.mode}
          onPick={(v) => {
            if (!v) return
            const rent = v === 'Rent'
            p.set({ mode: v as LForm['mode'], ...(rent ? { commissionType: 'Fixed', ...(p.f.commissionType === 'Rate' ? { commissionValue: '' } : {}) } : {}) })
          }}
        />
      </div>
      <div className="lffield">
        <Lab id="lfTypeL">Property type</Lab>
        <div className="lftiles" role="radiogroup" id="lfTiles" aria-labelledby="lfTypeL">
          {shown.map((t, i) => {
            const on = t.id === p.f.typeId
            return (
              <button
                key={t.id}
                ref={(el) => {
                  refs.current[i] = el
                }}
                type="button"
                role="radio"
                aria-checked={on}
                tabIndex={on || (!shown.some((x) => x.id === p.f.typeId) && i === 0) ? 0 : -1}
                className={'lftile' + (on ? ' on' : '')}
                onClick={() => pick(t)}
                onKeyDown={(e) => onKey(e, i)}
              >
                <TypeIcon icon={t.icon ?? defaultIcon(t.category, t.form)} />
                <span>{t.name}</span>
              </button>
            )
          })}
          {more.length > 0 && !open && (
            <button type="button" className="lftile more" onClick={() => setOpen(true)}>
              <Icon name="moreTypes" />
              <span>More types ({more.length})</span>
            </button>
          )}
        </div>
      </div>
    </>
  )
}

// ---------- step 2 ----------

function Step2(p: Props) {
  const { f, set } = p
  const locations = useData((s) => s.locations)
  const listings = useData((s) => s.listings)
  const deals = useData((s) => s.deals)
  const cities = p.cities
  const pickerRef = useRef<{ focus: () => void }>(null)
  const [dlg, setDlg] = useState<{ editing: LocationJSON | null; name: string; phases: boolean } | null>(null)
  const [dlgErr, setDlgErr] = useState('')
  const [busy, setBusy] = useState(false)

  const formCities = cities.filter((c) => c.inForms)
  const pickable = locations.filter((l) => (formCities.some((c) => c.id === l.cityId) && !l.hidden) || l.id === p.saved?.placeId)
  const place = p.place
  const city = place ? cities.find((c) => c.id === place.cityId) : null
  const pin = parsePin(f.pin)
  const pinGood = pin && pinOk(pin) ? pin : null
  const condo = p.info.form === 'condo'
  const phases = place ? place.phases.filter((x) => !x.removed || x.id === p.saved?.phaseId) : []
  const dl = detailsLabel(place?.kind ?? null, p.info.form, !!p.saved?.imported)

  const runSuggest = (pt: LatLng, nextPin: string) => {
    const s = suggestPlace(pt, pickable, f.placeManual ? f.placeId : null, metres)
    if (s.placeId === undefined) return set({ pin: nextPin, hint: s.hint, hintWarn: s.warn })
    const changed = s.placeId !== f.placeId
    set({ pin: nextPin, placeId: s.placeId, hint: s.hint, hintWarn: s.warn, ...(changed ? { barangayId: null, phaseId: null } : {}) })
  }
  const onPin = (v: string) => {
    const pt = parsePin(v)
    if (pt && pinOk(pt)) runSuggest(pt, v)
    else set({ pin: v })
  }

  // The pick map shows one city: the chosen place's, else the nearest place's, else Cagayan de Oro.
  const mapCityId = useMemo(() => {
    if (place) return place.cityId
    if (pinGood && pickable.length) return pickable.reduce((b, l) => (metres(pinGood, l) < metres(pinGood, b) ? l : b)).cityId
    return cities.find((c) => c.name === CDO)?.id ?? cities[0]?.id ?? null
  }, [place, pinGood, pickable, cities])
  const mapPlaces = pickable.filter((l) => l.cityId === mapCityId).map((l) => ({ id: l.id, name: l.name, lat: l.lat, lng: l.lng }))
  const dots = listings
    .filter((l) => l.id !== p.saved?.id && l.lat !== null && l.lng !== null && locations.find((x) => x.id === l.placeId)?.cityId === mapCityId)
    .map((l) => ({ lat: l.lat!, lng: l.lng! }))

  // Same property (04 §5).
  const dups = dupsOf(f, p.saved?.id ?? null, listings)

  // The phase hint (04 §12).
  const hint = place && phases.length && pinGood && !f.phaseId
    ? phaseHint(
        pinGood,
        [
          ...listings.filter((l) => l.placeId === place.id && l.phaseId && l.lat !== null && l.lng !== null && l.id !== p.saved?.id).map((l) => ({ phaseId: l.phaseId!, lat: l.lat!, lng: l.lng! })),
          ...deals.filter((d) => d.location.id === place.id && d.phase).map((d) => ({ phaseId: d.phase!.id, lat: d.lat, lng: d.lng })),
        ],
        phases,
        metres,
      )
    : null

  const savePlace = async (pd: PlaceDraft) => {
    if (busy || !dlg) return
    setBusy(true)
    setDlgErr('')
    const res = dlg.editing
      ? await api<{ location: LocationJSON }>(`/api/places/${dlg.editing.id}`, 'PATCH', placeBody(pd, dlg.editing))
      : await api<{ location: LocationJSON }>('/api/places', 'POST', placeBody(pd, null))
    setBusy(false)
    if (!res.ok) return setDlgErr(res.status === 422 && res.message ? res.message : 'That could not be saved. Check your connection and try again.')
    await useData.getState().refresh()
    if (!dlg.editing) set({ placeId: res.data.location.id, placeManual: true, barangayId: null, phaseId: null, hint: 'just added', hintWarn: false })
    setDlg(null)
    setTimeout(() => pickerRef.current?.focus(), 0)
  }

  const brgyList = city?.barangays ?? []
  let brgy: ReactNode
  if (!place)
    brgy = (
      <select id="lfBrgy" disabled>
        <option value="">Choose the subdivision or area first</option>
      </select>
    )
  else if (place.kind === 'Subdivision' && place.barangayId)
    brgy = (
      <select id="lfBrgy" disabled value={place.barangayId}>
        <option value={place.barangayId}>{brgyList.find((b) => b.id === place.barangayId)?.name ?? ''}</option>
      </select>
    )
  else
    brgy = (
      <select id="lfBrgy" value={f.barangayId ?? ''} onChange={(e) => set({ barangayId: e.target.value ? Number(e.target.value) : null })} {...errAttrs('barangayId', p)}>
        <option value="">Choose a barangay</option>
        {brgyList.map((b) => (
          <option key={b.id} value={b.id}>
            {b.name}
          </option>
        ))}
      </select>
    )
  const brgyHint = !place || !city ? '' : place.kind === 'Subdivision' && place.barangayId ? `from the subdivision, ${city.name}` : place.kind === 'Zone' ? `pick it here, ${city.name}` : city.name

  return (
    <>
      <Head n={2} q="Where is it?" line="Click the map to put the pin on the property, or paste the pin from Google Maps. The subdivision or area fills in from the pin." p={p} />
      <div className="lfwhere">
        <div className="lfcol">
          <div className="lffield">
            <Lab htmlFor="lfPin" tip="pin">
              Map pin (latitude, longitude)
            </Lab>
            <input id="lfPin" inputMode="decimal" autoComplete="off" placeholder="Such as 8.48930, 124.66200" value={f.pin} onChange={(e) => onPin(e.target.value)} onKeyDown={onEnterNext(p)} {...errAttrs('pin', p)} />
            <Err field="pin" p={p} />
          </div>
          <div className="lffield">
            <Lab id="lfPlaceL" tip="kind">
              Subdivision or area
            </Lab>
            <PlacePicker
              ref={pickerRef}
              id="lfPlace"
              groups={placeGroupsFor(pickable, cities)}
              cities={cities}
              value={f.placeId ? String(f.placeId) : ''}
              onPick={(v) => {
                const id = Number(v)
                const pl = pickable.find((x) => x.id === id)
                const far = pl && pinGood ? metres(pinGood, pl) : 0
                set({ placeId: id, placeManual: true, barangayId: null, phaseId: null, hint: far > 3000 ? `the pin is ${(Math.round(far / 100) / 10).toFixed(1)} km from its map center, check the pin` : '', hintWarn: far > 3000 })
              }}
              onAdd={(typed) => setDlg({ editing: null, name: typed, phases: false })}
              invalid={p.err?.field === 'placeId'}
              errorId="lfe-placeId"
              labelledBy="lfPlaceL"
            />
            {f.hint && <span className={'lfhint' + (f.hintWarn ? ' warn' : '')} id="lfPlaceHint">{f.hint}</span>}
            <Err field="placeId" p={p} />
            {place && place.kind === 'Subdivision' && place.phases.filter((x) => !x.removed).length === 0 && (
              <p className="lfask">
                {place.name} {condo ? 'has towers or buildings?' : 'has phases?'}{' '}
                <button type="button" className="link" id="lfAddPhases" aria-label={condo ? `Add the towers or buildings of ${place.name}` : `Add the phases of ${place.name}`} onClick={() => setDlg({ editing: place, name: '', phases: true })}>
                  Add them
                </button>
              </p>
            )}
          </div>
          <div className="lffield">
            <Lab htmlFor="lfBrgy" tip="brgy">
              Barangay
            </Lab>
            {brgy}
            {brgyHint && <span className="lfhint">{brgyHint}</span>}
            <Err field="barangayId" p={p} />
          </div>
          {phases.length > 0 && (
            <div className="lffield">
              <Lab htmlFor="lfPhase" tip="phase">
                {condo ? 'Tower or building, optional' : 'Phase, optional'}
              </Lab>
              <select id="lfPhase" value={f.phaseId ?? ''} onChange={(e) => set({ phaseId: e.target.value ? Number(e.target.value) : null })}>
                <option value="">{condo ? 'Choose a tower' : 'Choose a phase'}</option>
                {phases.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name}
                  </option>
                ))}
              </select>
              {hint && <span className="lfhint">{hint.text}</span>}
            </div>
          )}
          <div className="lffield">
            <Lab htmlFor="lfDetails" tip="ldetails">
              {dl.label}
            </Lab>
            <textarea
              id="lfDetails"
              rows={1}
              maxLength={120}
              className="lfgrow"
              placeholder={dl.placeholder}
              value={f.details}
              onChange={(e) => set({ details: e.target.value.replace(/[\r\n]+/g, ' ') })}
              onKeyDown={onEnterNext(p)}
              onInput={(e) => {
                const t = e.currentTarget
                t.style.height = 'auto'
                t.style.height = `${t.scrollHeight}px`
              }}
              {...errAttrs('details', p)}
            />
            {f.details.length > 80 && <span className="lfcount">{f.details.length} / 120</span>}
            {p.saved?.imported && !p.past && place?.kind === 'Subdivision' && !f.details.trim() && <span className="lfhint">Imported from Respacio. You can add this later.</span>}
            <Err field="details" p={p} />
          </div>
          {dups.length > 0 && (
            <p className="lfdup" role="status">
              <Icon name="copy" />
              <span>
                This property may already be in the app:{' '}
                <strong>
                  {dups.map((d) => `${d.code} (${dupWords(d.status)}${d.sellerName ? `, seller ${d.sellerName}` : ''})`).join(', ')}
                </strong>
                . Check with the team before publishing a second listing.
              </span>
            </p>
          )}
        </div>
        <PinMap
          pin={pinGood}
          places={mapPlaces}
          dots={dots}
          chosenId={f.placeId}
          fitLabel="Show the whole city"
          area={cities.find((c) => c.id === mapCityId)?.name}
          view={p.mapView}
          onPick={(pt) => runSuggest(pt, pinText(pt.lat, pt.lng))}
        />
      </div>
      {!p.past && (
        <div className="lfweb">
          <fieldset className="choices" id="lfWeb">
            <legend>
              Website location <InfoButton tip="webloc" />
            </legend>
            <label className="choice">
              <input type="radio" name="lfWeb" id="lfWebArea" checked={!f.webExact} onChange={() => set({ webExact: false })} />
              <span>
                <strong>Show the area only</strong>
                <span className="desc">A circle about 600 m wide, with the property somewhere inside.</span>
              </span>
            </label>
            <label className="choice">
              <input type="radio" name="lfWeb" id="lfWebExact" checked={f.webExact} onChange={() => set({ webExact: true })} />
              <span>
                <strong>Show the exact spot</strong>
                <span className="desc">A pin on the property. Only if the owner agrees.</span>
              </span>
            </label>
          </fieldset>
          <WebPreview pin={pinGood} exact={f.webExact} move={p.webMove} />
        </div>
      )}
      {dlg && (
        <PlaceDialog
          key={`${dlg.editing?.id ?? 'new'}-${dlg.name}`}
          open
          editing={dlg.editing}
          error={dlgErr}
          busy={busy}
          initialName={dlg.name}
          initialCenter={!dlg.editing && pinGood ? pinText(pinGood.lat, pinGood.lng) : undefined}
          nearestCityId={!dlg.editing && pinGood && pickable.length ? pickable.reduce((b, l) => (metres(pinGood, l) < metres(pinGood, b) ? l : b)).cityId : null}
          subOverride={
            dlg.phases
              ? condo
                ? 'Type each tower or building on its own line, such as Tower 1. They show in this listing right away.'
                : 'Type each phase on its own line, such as Phase 1. They show in this listing right away.'
              : pinGood
                ? 'The map center is set to your pin. Move it to the middle of the subdivision or area if you can.'
                : 'It shows up in this form right away, and in the filters and the pin suggestion.'
          }
          focusPhases={dlg.phases}
          onClose={() => setDlg(null)}
          onSubmit={(pd) => void savePlace(pd)}
          onInput={() => setDlgErr('')}
        />
      )}
    </>
  )
}

/** Other live listings of the same property (04 §5): the note in step 2 and the reminder in step 7. */
function dupsOf(f: LForm, savedId: number | null, listings: ListingJSON[]) {
  const key = f.details.trim() ? propertyKey(f.details) || null : null
  if (!f.placeId || !key) return []
  type D = { id: number | null; status: ListingJSON['status']; placeId: number; phaseId: number | null; propertyKey: string | null; code: string; sellerName: string | null }
  const me: D = { id: savedId, status: 'Active', placeId: f.placeId, phaseId: f.phaseId, propertyKey: key, code: '', sellerName: null }
  return listingDuplicates<D>(me, listings.map((l) => ({ id: l.id, status: l.status, placeId: l.placeId, phaseId: l.phaseId, propertyKey: l.propertyKey, code: l.code, sellerName: l.sellerName })))
}

/** Places grouped per city, as the picker lists them (05 §6.4). */
function placeGroupsFor(places: LocationJSON[], cities: CityJSON[]) {
  const order = [...cities].sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name))
  const used = order.filter((c) => places.some((x) => x.cityId === c.id))
  const many = used.length > 1
  return used.flatMap((c) =>
    (['Subdivision', 'Zone'] as const).flatMap((k) => {
      const ls = places.filter((x) => x.cityId === c.id && x.kind === k)
      const label = k === 'Subdivision' ? 'Subdivisions and projects' : 'Areas outside subdivisions'
      return ls.length ? [{ key: `${c.id}-${k}`, label: many ? `${c.name}: ${label}` : label, places: ls }] : []
    }),
  )
}

// ---------- step 3 ----------

function Counter({ k, p }: { k: CounterKey; p: Props }) {
  const condo = p.info.form === 'condo'
  const v = p.f[k]
  const def = COUNTERS[k]
  const minus = useRef<HTMLButtonElement>(null)
  const plus = useRef<HTMLButtonElement>(null)
  const press = (dir: 1 | -1) => {
    const next = counterStep(k, v, dir, condo)
    p.set({ [k]: next } as Partial<LForm>)
    setTimeout(() => {
      if (dir === 1 && !counterCanUp(k, next)) minus.current?.focus()
      if (dir === -1 && !counterCanDown(next)) plus.current?.focus()
    }, 0)
  }
  return (
    <div className="lfctr" data-ctr={k}>
      <span className="nm" id={`lfc-${k}`}>
        {def.label}
      </span>
      <button ref={minus} type="button" className="ctrb" aria-label={`Fewer ${def.noun}`} disabled={!counterCanDown(v)} onClick={() => press(-1)}>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M6 12h12" />
        </svg>
      </button>
      <span className={'val' + (v === null ? ' none' : '')} aria-live="polite" aria-labelledby={`lfc-${k}`} role="status">
        {counterText(k, v, condo)}
      </span>
      <button ref={plus} type="button" className="ctrb" aria-label={`More ${def.noun}`} disabled={!counterCanUp(k, v)} onClick={() => press(1)}>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M6 12h12M12 6v12" />
        </svg>
      </button>
    </div>
  )
}

function Step3(p: Props) {
  const { f, set } = p
  const x = fits(p.info)
  const zone = p.place?.kind === 'Zone'
  const keepOpt = (opts: readonly (readonly [string, string])[], v: string) => (v && !opts.some((o) => o[0] === v) ? [...opts, [v, v] as const] : opts)
  const conds = keepOpt(COND_OPTS, f.condition)
  const furns = keepOpt(FURN_OPTS, f.furnishing)
  return (
    <>
      <Head n={3} q="Tell us about the property" line="Fill in what you know. You can add the rest later." p={p} />
      <div className="lfgrid fit">
        <div className="lffield">
          <Lab htmlFor="lfArea" tip="area">
            {x.lot ? 'Lot area (sqm)' : 'Floor area (sqm)'}
          </Lab>
          <input id="lfArea" inputMode="decimal" placeholder="Such as 580" value={f.area} onChange={(e) => set({ area: e.target.value })} onKeyDown={onEnterNext(p)} {...errAttrs('area', p)} />
          <Err field="area" p={p} />
        </div>
        {x.house && (
          <div className="lffield">
            <Lab htmlFor="lfLotArea" tip="lotarea">
              Lot area (sqm)
            </Lab>
            <input id="lfLotArea" inputMode="decimal" placeholder="Such as 300" value={f.lotArea} onChange={(e) => set({ lotArea: e.target.value })} onKeyDown={onEnterNext(p)} {...errAttrs('lotArea', p)} />
            <Err field="lotArea" p={p} />
          </div>
        )}
        {x.lot && (
          <div className="lffield">
            <Lab htmlFor="lfFront" tip="frontage">
              {zone && !p.saved?.imported ? 'Frontage (m)' : 'Frontage (m), optional'}
            </Lab>
            <input id="lfFront" inputMode="decimal" placeholder="Such as 20" value={f.frontage} onChange={(e) => set({ frontage: e.target.value })} onKeyDown={onEnterNext(p)} {...errAttrs('frontage', p)} />
            <Err field="frontage" p={p} />
          </div>
        )}
      </div>
      {(x.rooms || x.parking) && (
        <div className="lfctrs">
          {x.rooms && <Counter k="beds" p={p} />}
          {x.rooms && <Counter k="baths" p={p} />}
          {x.parking && <Counter k="parking" p={p} />}
          {x.house && <Counter k="storeys" p={p} />}
        </div>
      )}
      {(x.house || x.condo || x.furnish) && (
        <div className="lfgrid fit">
          {x.condo && (f.parking ?? 0) > 0 && (
            <div className="lffield">
              <Lab htmlFor="lfParkIncl" tip="parkincl">
                Parking in the price?
              </Lab>
              <select id="lfParkIncl" value={f.parkingIncluded} onChange={(e) => set({ parkingIncluded: e.target.value })}>
                <option value="">Select</option>
                <option value="Included">Yes, included</option>
                <option value="Separate">No, sold separately</option>
              </select>
            </div>
          )}
          {x.condo && (
            <div className="lffield">
              <Lab htmlFor="lfFloor">Floor level</Lab>
              <input id="lfFloor" inputMode="numeric" placeholder="Such as 14" value={f.floorLevel} onChange={(e) => set({ floorLevel: e.target.value })} onKeyDown={onEnterNext(p)} {...errAttrs('floorLevel', p)} />
              <Err field="floorLevel" p={p} />
            </div>
          )}
          {x.house && (
            <div className="lffield">
              <Lab htmlFor="lfCond">Condition</Lab>
              <select id="lfCond" value={f.condition} onChange={(e) => set({ condition: e.target.value })}>
                <option value="">Select</option>
                {conds.map(([v, l]) => (
                  <option key={v} value={v}>
                    {l}
                  </option>
                ))}
              </select>
            </div>
          )}
          {x.house && (
            <div className="lffield">
              <Lab htmlFor="lfYear">Year built</Lab>
              <input id="lfYear" inputMode="numeric" placeholder="Such as 2018" value={f.yearBuilt} onChange={(e) => set({ yearBuilt: e.target.value })} onKeyDown={onEnterNext(p)} {...errAttrs('yearBuilt', p)} />
              <Err field="yearBuilt" p={p} />
            </div>
          )}
          {x.furnish && (
            <div className="lffield">
              <Lab htmlFor="lfFurn" tip="furnish">
                Furnishing
              </Lab>
              <select id="lfFurn" value={f.furnishing} onChange={(e) => set({ furnishing: e.target.value })}>
                <option value="">Select</option>
                {furns.map(([v, l]) => (
                  <option key={v} value={v}>
                    {l}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      )}
      {x.lot && (
        <>
          <div className="lffield">
            <Lab id="lfFeatL" tip="features">
              Tick if it applies
            </Lab>
            <div className="tags" role="group" aria-labelledby="lfFeatL">
              <label className={'tag' + (f.corner ? ' on' : '')}>
                <input type="checkbox" id="lfCorner" checked={f.corner} onChange={(e) => set({ corner: e.target.checked })} />
                Corner lot
              </label>
              <label className={'tag' + (f.ridgeView ? ' on' : '')}>
                <input type="checkbox" id="lfRidge" checked={f.ridgeView} onChange={(e) => set({ ridgeView: e.target.checked })} />
                Ridge view
              </label>
            </div>
          </div>
          <div className="lffield">
            <Lab id="lfTerrainL" tip="terrain">
              Terrain and shape
            </Lab>
            <SegButtons
              className="segb lfseg"
              labelledBy="lfTerrainL"
              optional
              options={[
                ['Flat', 'Flat'],
                ['Sloped', 'Sloped'],
                ['Irregular', 'Irregular'],
              ]}
              value={f.terrain || undefined}
              onPick={(v) => set({ terrain: v ?? '' })}
            />
          </div>
        </>
      )}
    </>
  )
}

// ---------- step 4 ----------

/** A label with the count at its end, and between them the words that may give away the exact location (issue #120 A2). */
function LeakLab({ htmlFor, text, count, children, p }: { htmlFor: string; text: string; count?: string; children: ReactNode; p: Props }) {
  const words = leakOf({ text, details: p.f.details, webExact: p.f.webExact, form: p.info.form, status: p.saved?.status ?? null })
  return (
    <span className="lflab lflkr">
      <label htmlFor={htmlFor}>{children}</label>
      {/* Always there, so a screen reader says the warning when it appears. */}
      <span className="lfleak" role="status" id={`${htmlFor}Leak`}>
        {words && (
          <>
            <Icon name="warn" />
            <span title={words}>
              <span className="lfwide">This may give away the exact location: </span>
              <span className="lfnarrow">May reveal the spot: </span>
              <b>{words}</b>
            </span>
          </>
        )}
      </span>
      {count && <span className="lfcount">{count}</span>}
    </span>
  )
}

function Step4(p: Props) {
  const { f, set } = p
  const place = p.place
  const city = place ? p.cities.find((c) => c.id === place.cityId) : null
  const idea = p.past
    ? ''
    : titleIdea({
        mode: f.mode,
        type: p.type,
        place: place?.name ?? null,
        kind: place?.kind ?? null,
        barangay: city?.barangays.find((b) => b.id === f.barangayId)?.name ?? null,
        city: city?.name ?? '',
        phase: place?.phases.find((x) => x.id === f.phaseId)?.name ?? null,
        beds: f.beds,
        area: Number(f.area.replace(/[,\s]/g, '')) || null,
        corner: f.corner,
        ridgeView: f.ridgeView,
        furnishing: f.furnishing || null,
      })
  // While the title is empty, or still an earlier suggestion whose facts have changed. A typed title is never touched.
  const cur = f.title.trim()
  const showIdea = !!idea && idea !== cur && (!cur || cur === f.usedIdea)
  // The line's height is held during typing: hiding it would move the description up mid-word.
  const [sugRoom, setSugRoom] = useState(false)
  if (showIdea && !sugRoom) setSugRoom(true)
  const sugTimer = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(sugTimer.current), [])
  return (
    <>
      <Head n={4} q="Add photos and describe it" line="Buyers look at the photos first. Add at least 5 if you can." p={p} />
      <div className="lffield">
        <Lab id="lfPhotosL" tip={f.webExact ? undefined : 'phhide'}>
          Photos
        </Lab>
        <PhotosField files={p.files} setFiles={p.setFiles} />
      </div>
      <div className="lffield">
        <LeakLab htmlFor="lfTitle" text={f.title} p={p} count={f.title ? `${f.title.length} / 80` : ''}>
          Title
        </LeakLab>
        <input
          id="lfTitle"
          maxLength={80}
          placeholder="Such as ridge-view lot in Xavier Estates Phase 1A"
          value={f.title}
          onChange={(e) => set({ title: e.target.value })}
          onKeyDown={onEnterNext(p)}
          onFocus={() => clearTimeout(sugTimer.current)}
          onBlur={() => {
            // After a click on the line itself, or on what is under it, has landed.
            sugTimer.current = setTimeout(() => setSugRoom(false), 200)
          }}
          {...errAttrs('title', p)}
        />
        <Err field="title" p={p} />
        {(showIdea || sugRoom) && (
          <p className="lfsug" id="lfSug" style={showIdea ? undefined : { visibility: 'hidden' }}>
            <span>
              Suggested: <b>{idea}</b>
            </span>
            <button
              type="button"
              className="link"
              id="lfSugUse"
              onClick={() => {
                set({ title: idea, usedIdea: idea })
                document.getElementById('lfTitle')?.focus()
              }}
            >
              Use this title
            </button>
          </p>
        )}
      </div>
      <div className="lffield">
        <LeakLab htmlFor="lfDesc" text={f.description} p={p}>
          Description
        </LeakLab>
        <textarea id="lfDesc" rows={6} maxLength={2000} placeholder="What a buyer or tenant should know, such as the view, nearby schools, title status and what is included" value={f.description} onChange={(e) => set({ description: e.target.value })} />
      </div>
      <div className="lfgrid">
        <div className="lffield">
          <Lab htmlFor="lfVideo">
            <Icon name="play" className="lficon" /> Video link, optional
          </Lab>
          <input id="lfVideo" inputMode="url" placeholder="YouTube, Facebook or TikTok link" value={f.videoUrl} onChange={(e) => set({ videoUrl: e.target.value })} onKeyDown={onEnterNext(p)} {...errAttrs('videoUrl', p)} />
          <Err field="videoUrl" p={p} />
        </div>
        <div className="lffield">
          <Lab htmlFor="lfTour">
            <Icon name="tour" className="lficon" /> 360 tour link, optional
          </Lab>
          <input id="lfTour" inputMode="url" placeholder="Matterport or 3DVista link" value={f.tourUrl} onChange={(e) => set({ tourUrl: e.target.value })} onKeyDown={onEnterNext(p)} {...errAttrs('tourUrl', p)} />
          <Err field="tourUrl" p={p} />
        </div>
      </div>
    </>
  )
}

// ---------- step 5 ----------

function Step5(p: Props) {
  const { f, set } = p
  const deals = useCompsDeals()
  const today = useData((s) => s.today)
  const rent = f.mode === 'Rent'
  const city = p.place ? p.cities.find((c) => c.id === p.place!.cityId) : null
  const area = Number(f.area.replace(/[,\s]/g, '')) || null
  const price = Number(f.price.replace(/[,\s]/g, '')) || null
  const guide =
    p.place && f.typeId
      ? priceGuide(
          { id: p.saved?.id ?? null, placeId: p.place.id, mode: f.mode, price, area, type: p.info, typeId: f.typeId, place: p.place.name },
          deals,
          { compsCity: !!city?.usedForComps, today },
        )
      : []
  return (
    <>
      <Head n={5} q={rent ? 'Set the rent' : 'Set the price'} line={rent ? 'Type the monthly rent.' : 'Type the asking price. Closed deals nearby show here when there are enough to compare.'} p={p} />
      <div className="lffield">
        <Lab htmlFor="lfPrice" tip="lasking">
          {rent ? 'Monthly rent (₱)' : 'Asking price (₱)'}
        </Lab>
        <PesoInput id="lfPrice" className="lfbigpeso" placeholder={rent ? 'Such as 35,000' : 'Such as 21,500,000'} value={f.price} onChange={(v) => set({ price: v })} onKeyDown={onEnterNext(p)} {...errAttrs('price', p)} />
        <Err field="price" p={p} />
      </div>
      <label className="lfpur">
        <input type="checkbox" id="lfPur" checked={f.priceHidden} onChange={(e) => set({ priceHidden: e.target.checked })} />
        <span>
          <strong>Show “Price upon request” on the website</strong>
          <small>For sellers who do not want their price public. Still type the price above: only the team sees it, and it still counts in the price check.</small>
        </span>
      </label>
      {guide.length > 0 && (
        <div className="lfhint2" aria-live="polite" id="lfGuide">
          {guide.map((g, i) => (
            <p key={i} className={(i === 0 && price && area ? 'pp' : '') + (g.warn ? ' warn' : '')}>
              {g.bold ? (
                <>
                  {g.text.split(g.bold)[0]}
                  <strong>{g.bold}</strong>
                  {g.text.split(g.bold)[1]}
                </>
              ) : (
                g.text
              )}
            </p>
          ))}
        </div>
      )}
    </>
  )
}

// ---------- step 6 ----------

function Step6(p: Props) {
  const { f, set } = p
  const rent = f.mode === 'Rent'
  const price = Number(f.price.replace(/[,\s]/g, '')) || null
  const value = Number(f.commissionValue.replace(/[,₱%\s]/g, '')) || null
  const ctype = rent ? 'Fixed' : f.commissionType
  const hint = commHint(f.mode, f.commissionValue.trim() ? ctype : null, value, price)
  const tidySocial = () => {
    const s = f.social.trim() ? socParse(f.socialPlatform, f.social) : null
    if (s && f.socialPlatform !== 'Other') set({ socialPlatform: s.platform as Platform, social: s.user || s.url })
  }
  return (
    <>
      <Head
        n={6}
        q={rent ? 'Owner and agreement' : 'Seller and agreement'}
        extra={
          <span className="team lfteam">
            <Icon name="lock" />
            Team only
            <InfoButton tip="teamonly" />
          </span>
        }
        line="Only the Zeta team sees this step. It never shows on the website or in posts. Skip what you do not have yet."
        p={p}
      />
      <h3 className="lfsub first">
        Listing agreement <InfoButton tip="agreement" />
      </h3>
      <div className="lffield">
        <Lab id="lfAgTypeL">{p.saved?.imported ? 'Agreement type, optional' : 'Agreement type'}</Lab>
        <SegButtons
          id="lfAgType"
          errorId={p.err?.field === 'agreementType' ? 'lfe-agreementType' : undefined}
          className="segb lfseg"
          labelledBy="lfAgTypeL"
          optional
          options={[
            ['Exclusive', 'Exclusive'],
            ['Non-exclusive', 'Non-exclusive'],
          ]}
          value={f.agreementType || undefined}
          onPick={(v) => set({ agreementType: (v ?? '') as LForm['agreementType'] })}
        />
        <Err field="agreementType" p={p} />
      </div>
      <div className="lfgrid">
        <div className="lffield">
          <Lab id="lfSignedL" tip="agsigned">
            Date signed
          </Lab>
          <DateField id="lfSigned" labelledBy="lfSignedL" value={f.agreementSignedOn} onChange={(v) => set({ agreementSignedOn: v })} />
        </div>
        <div className="lffield">
          <Lab id="lfEndL">{f.agreementType === 'Exclusive' ? 'End date' : 'End date, optional'}</Lab>
          <DateField id="lfEnd" labelledBy="lfEndL" value={f.agreementEndsOn} onChange={(v) => set({ agreementEndsOn: v })} invalid={p.err?.field === 'agreementEndsOn'} describedBy={p.err?.field === 'agreementEndsOn' ? 'lfe-agreementEndsOn' : undefined} />
          <Err field="agreementEndsOn" p={p} />
        </div>
      </div>
      {!rent && (
        <div className="lffield">
          <Lab id="lfCommTL" tip="commission">
            Commission
          </Lab>
          <SegButtons
            className="segb lfseg"
            labelledBy="lfCommTL"
            options={[
              ['Rate', 'Rate (%)'],
              ['Fixed', 'Fixed amount (₱)'],
            ]}
            value={f.commissionType}
            onPick={(v) => v && v !== f.commissionType && set({ commissionType: v as 'Rate' | 'Fixed', commissionValue: '' })}
          />
        </div>
      )}
      <div className="lfgrid">
        <div className="lffield">
          <Lab htmlFor="lfComm" tip={rent ? 'commission' : undefined}>
            {rent ? 'Commission, fixed amount (₱)' : ctype === 'Rate' ? 'Commission rate (%)' : 'Fixed commission (₱)'}
          </Lab>
          <span className={'lfaffix' + (ctype === 'Rate' ? ' pct' : ' peso')}>
            {ctype === 'Rate' ? (
              <>
                {/* Sits right after the typed number; hidden while the box is empty (05 §6.2). */}
                {f.commissionValue && (
                  <span className="pct" aria-hidden="true">
                    <i>{f.commissionValue}</i>%
                  </span>
                )}
                <input id="lfComm" inputMode="decimal" placeholder="Such as 3" value={f.commissionValue} onChange={(e) => set({ commissionValue: e.target.value })} onKeyDown={onEnterNext(p)} {...errAttrs('commissionValue', p)} />
              </>
            ) : (
              <PesoInput id="lfComm" placeholder={rent ? 'Such as one month, 35,000' : 'Such as 300,000'} value={f.commissionValue} onChange={(v) => set({ commissionValue: v })} onKeyDown={onEnterNext(p)} {...errAttrs('commissionValue', p)} />
            )}
          </span>
          {hint && <span className="lfhint">{hint}</span>}
          <Err field="commissionValue" p={p} />
        </div>
      </div>
      <h3 className="lfsub">{rent ? 'Owner' : 'Seller'}</h3>
      <div className="lfgrid seller">
        <div className="lffield">
          <Lab htmlFor="lfSeller">{rent ? 'Owner’s name' : 'Seller’s name'}</Lab>
          <input id="lfSeller" maxLength={80} placeholder="Such as Maria Santos" value={f.sellerName} onChange={(e) => set({ sellerName: e.target.value })} onKeyDown={onEnterNext(p)} />
        </div>
        <div className="lffield">
          <Lab htmlFor="lfPhone">Mobile number</Lab>
          <span className="phonef">
            <select aria-label="Country code" value={f.phoneCountry} onChange={(e) => set({ phoneCountry: e.target.value as LForm['phoneCountry'] })}>
              {COUNTRIES.map((c) => (
                <option key={c.c} value={c.c}>
                  {c.flag} +{c.dial}
                </option>
              ))}
            </select>
            <PhoneInput id="lfPhone" placeholder="917 123 4567" country={f.phoneCountry} value={f.phone} onChange={(phoneCountry, phone) => set({ phoneCountry, phone })} onKeyDown={onEnterNext(p)} {...errAttrs('phone', p)} />
          </span>
          <Err field="phone" p={p} />
        </div>
        <div className="lffield">
          <Lab htmlFor="lfEmail">Email, optional</Lab>
          <input id="lfEmail" type="email" maxLength={80} placeholder="Such as maria@example.com" value={f.sellerEmail} onChange={(e) => set({ sellerEmail: e.target.value })} onKeyDown={onEnterNext(p)} {...errAttrs('email', p)} />
          <Err field="email" p={p} />
        </div>
        <div className="lffield">
          <Lab htmlFor="lfSocial">Social media, optional</Lab>
          <SocialField
            platform={f.socialPlatform}
            onPlatform={(socialPlatform) => set({ socialPlatform })}
            input={{
              id: 'lfSocial',
              maxLength: 200,
              autoComplete: 'off',
              placeholder: f.socialPlatform === 'Other' ? 'Full link, https://…' : 'Username or link',
              value: f.social,
              onChange: (e) => set({ social: e.target.value }),
              onBlur: tidySocial,
              onKeyDown: onEnterNext(p),
              ...errAttrs('social', p),
            }}
          />
          <Err field="social" p={p} />
        </div>
      </div>
      <div className="lffield">
        <Lab htmlFor="lfNotes" tip="note">
          Team notes
        </Lab>
        <textarea id="lfNotes" rows={3} maxLength={300} placeholder="Anything the team should know, such as best time to call or keys with the guard" value={f.teamNotes} onChange={(e) => set({ teamNotes: e.target.value })} />
      </div>
      <h3 className="lfsub">Documents</h3>
      <DocsField files={p.files} setFiles={p.setFiles} />
    </>
  )
}

// ---------- step 7 ----------

function Step7(p: Props) {
  const { f, set } = p
  const today = useData((s) => s.today)
  const listings = useData((s) => s.listings)
  const [editDate, setEditDate] = useState(false)
  const missing = p.needs
  const draftish = !p.published
  const dups = dupsOf(f, p.saved?.id ?? null, listings)
  const reminders: { text: string; icon: IconName; field: string; step: Step; action?: string }[] = []
  const okPhotos = p.files.photos.filter((x) => x.state === 'ok')
  if (!okPhotos.length) reminders.push({ text: 'No photos yet', icon: 'camera', field: 'photos', step: 4 })
  if (!p.past) {
    const typedFrontage = Number(f.frontage.replace(/[,\s]/g, '')) || null
    for (const g of importGaps({ imported: !!p.saved?.imported, kind: p.place?.kind ?? null, type: p.info, details: f.details, frontage: typedFrontage, agreementType: f.agreementType || null }))
      reminders.push({ text: `No ${g.word}`, icon: g.icon, ...g.fix })
    for (const a of leakReminders({ title: f.title, description: f.description, details: f.details, webExact: f.webExact, form: p.info.form, status: p.saved?.status ?? 'Draft' }))
      reminders.push({ text: a.text, icon: 'pin', field: a.key === 'leak-title' ? 'title' : 'description', step: 4, action: a.action })
  }
  if (!p.files.docs.some((d) => d.slot === 'agreement' && d.state === 'ok')) reminders.push({ text: 'No listing agreement attached yet', icon: 'document', field: 'agreement', step: 6 })
  if (f.agreementType === 'Exclusive' && !f.agreementEndsOn) reminders.push({ text: 'Exclusive agreement has no end date', icon: 'calendar', field: 'agreementEndsOn', step: 6 })
  for (const d of dups) reminders.push({ text: `Same property as ${d.code} (${dupWords(d.status)}${d.sellerName ? `, seller ${d.sellerName}` : ''})`, icon: 'copy', field: 'details', step: 2 })

  const price = Number(f.price.replace(/[,\s]/g, '')) || null
  const rooms = roomFacts({ beds: f.beds, baths: f.baths, parking: f.parking })
  const sizes = sizeFacts({ area: Number(f.area.replace(/[,\s]/g, '')) || null, lotArea: Number(f.lotArea.replace(/[,\s]/g, '')) || null }, p.info)
  const where = `${p.place?.name ?? ''}${f.details ? ` · ${f.details}` : ''}`
  const priceText = price ? (f.mode === 'Rent' ? `₱${price.toLocaleString('en-US')}` : price >= 1e6 ? `₱${(price / 1e6).toFixed(2).replace(/\.?0+$/, '')}M` : `₱${price.toLocaleString('en-US')}`) : null

  const showCal = editDate || (draftish && f.dateListedByHand) || p.err?.field === 'dateListed'
  return (
    <>
      <Head
        n={7}
        q={p.published ? 'Review your changes' : 'Review and publish'}
        line={p.published ? 'Check the listing card, then save your changes.' : 'Check the listing card, then publish it or save it as a draft.'}
        p={p}
      />
      <div className="lfreview">
        <div>
          <h3 className="lfh3">How it shows on the Listings page</h3>
          <div className="lcard lfprev" aria-hidden="true">
            <div className="lphoto">
              {okPhotos[0]?.url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={okPhotos[0].url} alt="" />
              ) : (
                <div className="lnophoto">
                  <Icon name="camera" />
                  <span>Add photos</span>
                </div>
              )}
              {reminders.length > 0 && <span className="sash bad">Needs attention</span>}
              {p.saved?.code && <span className="lcode">{p.saved.code}</span>}
            </div>
            <div className="lcbody">
              <div className="lprice">
                {priceText ? (
                  <span className="num">
                    {priceText}
                    {f.mode === 'Rent' && <small>/mo</small>}
                  </span>
                ) : (
                  <span className="none">{f.mode === 'Rent' ? 'No rent yet' : 'No price yet'}</span>
                )}
                {f.priceHidden && priceText && (
                  <span className="lpur">
                    <Icon name="eyeOff" />
                    Upon request
                  </span>
                )}
              </div>
              {rooms && <p className="lrooms">{rooms}</p>}
              <p className="lsizes">{sizes || p.type?.name}</p>
              <p className="lplace">{where}</p>
            </div>
          </div>
        </div>
        <div className="lfrevright">
          {missing.length > 0 ? (
            <div id="lfStill">
              <h3 className="lfh3">{p.published ? 'Still needed to save' : 'Still needed to publish'}</h3>
              <NeedList needs={missing} onPick={(n) => p.focusField(n.field, n.step)} />
              {draftish && <p className="muted lfsmall">You can still save it as a draft and finish it later.</p>}
            </div>
          ) : (
            <p className="lfready" id="lfReady">
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <circle cx="12" cy="12" r="9.5" />
                <path d="M7.5 12.5l3 3 6-6.5" />
              </svg>
              {p.published ? 'Ready to save' : 'Ready to publish'}
            </p>
          )}
          {reminders.length > 0 && (
            <>
              <h3 className="lfh3">Needs attention</h3>
              <div className="lpattn" role="note" aria-label="Needs attention">
                {reminders.map((r) => (
                  <button key={r.text} type="button" className="item fix" onClick={() => p.focusField(r.field, r.step)}>
                    <Icon name={r.icon} />
                    <span className="t">{r.text}</span>
                    <span className="fixlink">{r.action ?? 'Fix'}</span>
                  </button>
                ))}
              </div>
              <p className="muted lfsmall">These are reminders. They do not stop you from {p.published ? 'saving' : 'publishing'}.</p>
            </>
          )}
          {!p.past && (
            <ul className="lfneed lfset">
              <li id="lfWebRow">
                <div>
                  <b>Website location</b>
                  <span>{f.pin.trim() ? webWord(f.webExact) : 'Add the map pin first'}</span>
                </div>
                <button type="button" className="link" id="lfWebChg" aria-label="Change the website location" onClick={() => p.focusField('webExact', 2)}>
                  Change
                </button>
              </li>
            </ul>
          )}
        </div>
      </div>
      <div className="lfdate" id="lfDateBox">
        {draftish && !f.dateListedByHand && (
          <p>
            <strong>Date listed</strong> · Today, the day you publish ·{' '}
            <button type="button" className="link" id="lfDateChange" onClick={() => set({ dateListedByHand: true, dateListed: today })}>
              Already on the market before today? Change it
            </button>
          </p>
        )}
        {draftish && f.dateListedByHand && (
          <p>
            Use this when the property was already on the market before it was added here, such as a listing moved over from Respacio. Days on market count from this date.{' '}
            <button type="button" className="link" id="lfDateReset" onClick={() => set({ dateListedByHand: false, dateListed: '' })}>
              Use the day I publish instead
            </button>
          </p>
        )}
        {p.published && !editDate && (
          <p>
            <strong>Date listed</strong> · {f.dateListed ? fmtDate(f.dateListed) : ''} ·{' '}
            <button type="button" className="link" id="lfDateChange" onClick={() => setEditDate(true)}>
              Change
            </button>
          </p>
        )}
        {showCal && (
          <div className="lffield">
            <Lab id="lfDateL">Date listed</Lab>
            <DateField id="lfDate" labelledBy="lfDateL" value={f.dateListed} max={today} onChange={(v) => set({ dateListed: v })} invalid={p.err?.field === 'dateListed'} describedBy={p.err?.field === 'dateListed' ? 'lfe-dateListed' : undefined} />
            <Err field="dateListed" p={p} />
          </div>
        )}
      </div>
    </>
  )
}
