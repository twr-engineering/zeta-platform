'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useRef, useState } from 'react'

import { useConfirm } from '@/components/Confirm'
import { Icon } from '@/components/Icon'
import { pinViewStore } from '@/components/map/PinMap'
import { useToast } from '@/components/Toast'
import type { LocationJSON } from '@/lib/data'
import type { ListingJSON } from '@/lib/data-listings'
import { firstShownType, type TypeInfo } from '@/lib/deals'
import { exampleMove, statusWord, type WebMove } from '@/lib/listings'
import {
  FIELD_STEP,
  blankForm,
  changedBody,
  checkForm,
  formBody,
  formDirty,
  formField,
  formFromListing,
  needList,
  softListing,
  stepDone,
  stepNames,
  stepNeedText,
  type FormCtx,
  type LForm,
  type Step,
} from '@/lib/listings/form'
import { NO_FILES, filesBody, filesChanged, filesFromSaved, uploading, type FilesState } from '@/lib/listings/formFiles'
import type { DocumentJSON, PhotoJSON } from '@/lib/data-files'
import { api, useData } from '@/lib/store'

import { FormSteps } from './FormSteps'
import { useFreshPhotoLinks } from './useFreshPhotoLinks'

export type FormErr = { field: string | null; message: string } | null

/** Element ids per field: errors focus them, Fix links put the cursor there (06b §11.2, §13). */
export const FIELD_ID: Record<string, string> = {
  typeId: 'lfTiles', pin: 'lfPin', webExact: 'lfWeb', placeId: 'lfPlace', barangayId: 'lfBrgy', phaseId: 'lfPhase', details: 'lfDetails', area: 'lfArea', lotArea: 'lfLotArea',
  frontage: 'lfFront', yearBuilt: 'lfYear', floorLevel: 'lfFloor', title: 'lfTitle', description: 'lfDesc', videoUrl: 'lfVideo', tourUrl: 'lfTour',
  price: 'lfPrice', dateListed: 'lfDate', agreementType: 'lfAgType', agreement: 'lfAgType', agreementSignedOn: 'lfSigned', agreementEndsOn: 'lfEnd',
  commissionValue: 'lfComm', sellerName: 'lfSeller', phone: 'lfPhone', email: 'lfEmail', social: 'lfSocial', teamNotes: 'lfNotes', photos: 'lfq-4',
}

const STEPS: Step[] = [1, 2, 3, 4, 5, 6, 7]

/** Puts the cursor in a field (scrolled into view), or on the step's question when there is none. */
function focusFieldDom(field: string | null, st: Step) {
  const el = field ? document.getElementById(FIELD_ID[field] ?? '') : null
  if (!el) return document.getElementById(`lfq-${st}`)?.focus()
  // A group of choices takes the cursor on the choice that Tab would stop at.
  const at = el.matches('[role="radiogroup"], fieldset') ? (el.querySelector<HTMLElement>('[role="radio"][tabindex="0"], input:checked') ?? el) : el
  el.scrollIntoView({ block: 'center' })
  at.focus({ preventScroll: true })
}
const MARK_MS = 250

type Dup = { id: number; code: string; status: ListingJSON['status']; sellerName: string | null }
type Saved = { listing: ListingJSON }

/**
 * The stepped listing form (v2 PRD 06b): Add at `/listings/new`, Edit at `/listings/{id}/edit`
 * (`?focus={field}` opens on that field; `?step=review` on the Review step). Nothing blocks moving
 * between steps; only Publish and Save changes check the publish must-haves.
 */
export function ListingForm({ id }: { id: number | null }) {
  const router = useRouter()
  const toast = useToast()
  const ask = useConfirm()
  const status = useData((s) => s.status)
  const types = useData((s) => s.types)
  const locations = useData((s) => s.locations)
  const cities = useData((s) => s.cities)
  const today = useData((s) => s.today)

  const [saved, setSaved] = useState<ListingJSON | null>(null)
  const [gone, setGone] = useState(false)
  const [f, setF] = useState<LForm | null>(null)
  const [loaded, setLoaded] = useState<LForm | null>(null)
  const [step, setStep] = useState<Step>(1)
  const [visited, setVisited] = useState<Set<Step>>(() => new Set([1]))
  // Steps moved away from: what publishing needs shows on them from then on, never on a first visit (issue #72).
  const [left, setLeft] = useState<Set<Step>>(() => new Set())
  const [err, setErr] = useState<FormErr>(null)
  const [saving, setSaving] = useState(false)
  const [marksFor, setMarksFor] = useState<LForm | null>(null)
  const [files, setFiles] = useState<FilesState>(NO_FILES)
  const [loadedFiles, setLoadedFiles] = useState<FilesState>(NO_FILES)
  const leaving = useRef(false)
  const [mapView] = useState(pinViewStore)
  // The circle's move for the step 2 preview: the saved one, or an example until the first save picks it.
  const [webMove, setWebMove] = useState<WebMove>(exampleMove)
  /** One save at a time: a double click on Publish sends once (LF-044). */
  const busy = useRef(false)
  const once = (fn: () => Promise<void>) => async () => {
    if (busy.current) return
    busy.current = true
    try {
      await fn()
    } finally {
      busy.current = false
    }
  }
  const top = useRef<HTMLDivElement>(null)
  const isEdit = id !== null

  // ----- load -----
  // A new listing starts once the bootstrap is in, with the first shown type picked (04 §16).
  if (!isEdit && !f && status === 'ready') {
    const b = blankForm(firstShownType(types)?.id ?? null)
    setF(b)
    setLoaded(b)
    setMarksFor(b)
  }
  useEffect(() => {
    if (status !== 'ready' || f || !isEdit) return
    let dead = false
    void api<{ listing: ListingJSON; photos: PhotoJSON[]; documents: DocumentJSON[]; webMove: WebMove | null }>(`/api/listings/${id}`, 'GET').then((res) => {
      if (dead) return
      if (!res.ok) return setGone(true)
      const form = formFromListing(res.data.listing)
      setSaved(res.data.listing)
      if (res.data.webMove) setWebMove(res.data.webMove)
      setF(form)
      setLoaded(form)
      setMarksFor(form)
      const fs = filesFromSaved(res.data.photos, res.data.documents)
      setFiles(fs)
      setLoadedFiles(fs)
      setVisited(new Set(STEPS))
      const q = new URLSearchParams(window.location.search)
      const focus = q.get('focus')
      const st: Step = q.get('step') === 'review' ? 7 : focus && FIELD_STEP[focus] ? FIELD_STEP[focus] : 1
      setStep(st)
      setTimeout(() => focusFieldDom(focus, st), 60)
    })
    return () => {
      dead = true
    }
  }, [status, f, isEdit, id, types])

  useFreshPhotoLinks(id, files, setFiles)

  // The marks refresh 250 ms after typing stops (06b §2).
  useEffect(() => {
    if (!f) return
    const t = setTimeout(() => setMarksFor(f), MARK_MS)
    return () => clearTimeout(t)
  }, [f])

  const type = f ? (types.find((t) => t.id === f.typeId) ?? null) : null
  const info: TypeInfo = type ? { form: type.form, category: type.category } : { form: 'lot', category: 'Residential' }
  const place: LocationJSON | null = f && f.placeId ? (locations.find((l) => l.id === f.placeId) ?? null) : null
  const kind = place ? place.kind : null
  const lstatus = saved?.status ?? null
  const published = !!lstatus && lstatus !== 'Draft'
  const soft = softListing(lstatus, !!saved?.liveDealId)
  const past = lstatus === 'Closed' || lstatus === 'Off'
  const ctx: FormCtx = { info, kind, soft, imported: !!saved?.imported, past }
  const markForm = marksFor ?? f
  const needs = markForm ? needList(markForm, ctx) : []
  const photosOk = files.photos.filter((x) => x.state === 'ok').length
  const agreementOk = files.docs.filter((x) => x.slot === 'agreement' && x.state === 'ok').length
  const done = markForm ? stepDone(markForm, ctx, { photos: photosOk, agreementFiles: agreementOk }) : null
  const dirty = !!f && !!loaded && (formDirty(f, loaded) || filesChanged(files, loadedFiles))
  const busyFiles = uploading(files)

  // ----- leave guards (06b §12) -----
  const discardAsk = useCallback(
    (go: () => void, onCancel?: () => void) =>
      isEdit
        ? ask('Discard your changes?', 'Your edits to this listing will be lost.', 'Discard', go, onCancel)
        : ask('Discard this listing?', 'What you typed will be lost.', 'Discard', go, onCancel),
    [ask, isEdit],
  )
  const sentinel = useRef(false)
  const pendingGo = useRef<(() => void) | null>(null)
  const leave = useCallback((go: () => void) => {
    leaving.current = true
    useData.getState().setLeaveGuard(null)
    if (sentinel.current) {
      sentinel.current = false
      pendingGo.current = go
      window.history.back()
    } else go()
  }, [])
  // The latest values, kept in step on every keystroke (not only after the next render), so a
  // click that lands right after typing still sees the typing (v2 M9 pass: WebKit on staging).
  const latest = useRef({ f, loaded, files, loadedFiles })
  // The form copy only follows the state when the state's form changed: a render that was already
  // under way when a key was typed must not write the older form back over the typed one.
  const syncedF = useRef(f)
  useEffect(() => {
    const nextF = f !== syncedF.current ? f : latest.current.f
    syncedF.current = f
    latest.current = { f: nextF, loaded, files, loadedFiles }
  })
  const isDirty = useCallback(() => {
    const x = latest.current
    return !!x.f && !!x.loaded && (formDirty(x.f, x.loaded) || filesChanged(x.files, x.loadedFiles))
  }, [])
  // The frame's links ask through this guard for as long as the form is open; it decides at click time.
  useEffect(() => {
    useData.getState().setLeaveGuard((go) => (isDirty() ? discardAsk(() => leave(go)) : leave(go)))
  }, [isDirty, discardAsk, leave])
  // Browser Back: an extra history entry once there is typing catches it.
  useEffect(() => {
    if (!dirty) return
    if (!sentinel.current) {
      window.history.pushState(null, '', window.location.href)
      sentinel.current = true
    }
  }, [dirty])
  useEffect(() => {
    const onPop = () => {
      if (pendingGo.current) {
        const go = pendingGo.current
        pendingGo.current = null
        setTimeout(go, 0)
        return
      }
      if (!sentinel.current) return
      sentinel.current = false
      discardAsk(
        () => {
          leaving.current = true
          useData.getState().setLeaveGuard(null)
          window.history.back()
        },
        () => {
          window.history.pushState(null, '', window.location.href)
          sentinel.current = true
        },
      )
    }
    window.addEventListener('popstate', onPop)
    return () => {
      window.removeEventListener('popstate', onPop)
      useData.getState().setLeaveGuard(null)
    }
  }, [discardAsk])
  useEffect(() => {
    const onUnload = (ev: BeforeUnloadEvent) => {
      if (leaving.current || !isDirty()) return
      ev.preventDefault()
      ev.returnValue = ''
    }
    window.addEventListener('beforeunload', onUnload)
    return () => window.removeEventListener('beforeunload', onUnload)
  }, [isDirty])

  const cancel = () => {
    const go = () => router.push('/listings')
    if (isDirty()) discardAsk(() => leave(go))
    else leave(go)
  }

  // ----- moving between steps -----
  // On phones the step bar scrolls sideways: keep the current step in view, also when Edit first opens (#111).
  const steps = useRef<HTMLElement>(null)
  const ready = !!f && !!done
  useEffect(() => {
    const row = steps.current
    const cur = row?.querySelector<HTMLElement>('[aria-current="step"]')
    if (row && cur) row.scrollLeft = cur.offsetLeft - (row.clientWidth - cur.offsetWidth) / 2
  }, [step, ready])
  const goStep = (n: Step, focusQ = true) => {
    if (n !== step) setLeft((v) => new Set(v).add(step))
    setStep(n)
    // The marks catch up at once: on Review, a row that leaves late would move the links below it.
    setMarksFor(latest.current.f)
    setVisited((v) => new Set(v).add(n))
    setErr(null)
    requestAnimationFrame(() => {
      const t = top.current?.getBoundingClientRect().top ?? 0
      if (t < 0) top.current?.scrollIntoView({ block: 'start' })
      if (focusQ) document.getElementById(`lfq-${n}`)?.focus({ preventScroll: true })
    })
  }
  /** Moves to the field's step and puts the cursor in it (Fix and Add links, errors). */
  const focusField = (field: string | null, st: Step) => {
    if (st !== step) goStep(st, false)
    setTimeout(() => focusFieldDom(field, st), 30)
  }
  const showErr = (field: string | null, message: string) => {
    const fld = formField(field)
    const st = fld && FIELD_STEP[fld] ? FIELD_STEP[fld] : step
    if (st !== step) setLeft((v) => new Set(v).add(step))
    setStep(st)
    setVisited((v) => new Set(v).add(st))
    setErr({ field: fld, message })
    setTimeout(() => focusFieldDom(fld, st), 30)
  }

  const set = (patch: Partial<LForm>) => {
    // Updated here, at the keystroke: React may run a state updater only at the next render, after a click.
    const cur = latest.current.f
    if (!cur) return
    const next = { ...cur, ...patch }
    latest.current = { ...latest.current, f: next }
    setF(next)
    if (err?.field && Object.keys(patch).some((k) => k === err.field || (err.field === 'details' && k === 'details'))) setErr(null)
  }

  // ----- saving (06b §11) -----
  const finish = (l: ListingJSON, kindOfSave: 'draft' | 'published' | 'updated') => {
    leaving.current = true
    useData.getState().setLeaveGuard(null)
    const s = useData.getState()
    s.upsertListing(l)
    const tab = l.status === 'Draft' ? 'drafts' : l.status === 'Closed' ? 'closed' : l.status === 'Off' ? 'off' : l.status === 'Reserved' ? 'reserved' : 'active'
    const cur = s.lst.tab
    const shows = cur === 'all' || cur === tab || cur === 'attention'
    s.clearListingFilters()
    s.setLst({ tab: shows && cur !== 'attention' ? cur : tab })
    s.setSelListing(l.id)
    const placeName = locations.find((x) => x.id === l.placeId)?.name ?? ''
    const what = kindOfSave === 'draft' ? 'Draft saved' : kindOfSave === 'published' ? 'Listing published' : 'Listing updated'
    toast(`${what}: ${l.code}, ${placeName}`)
    const go = () => router.push('/listings')
    if (sentinel.current) {
      sentinel.current = false
      pendingGo.current = go
      window.history.back()
    } else go()
  }

  const failed = (res: { status: number; code: string; message?: string; field?: string; body?: unknown }, retry: (o: { confirmDuplicate?: boolean; overwrite?: boolean }) => void, o: { publishing: boolean; asNew: () => void }) => {
    if (res.code === 'validation' || res.status === 422) return showErr(res.field ?? null, res.message ?? 'That could not be saved. Check your connection and try again.')
    if (res.code === 'duplicate_warning') {
      const dups = ((res.body as { duplicates?: Dup[] } | null)?.duplicates ?? []) as Dup[]
      const p = f && place ? `${place.name} ${f.details}`.trim() : ''
      const list = dups.map((d) => `${d.code} (${statusWord(d.status, f?.mode ?? 'Sale').toLowerCase()}${d.sellerName ? `, ${d.sellerName}` : ''})`).join(' and ')
      const again = published ? 'Save these changes anyway?' : 'Publish this listing anyway?'
      return ask('This property may already be listed', `${p} is already in the app as ${list}. ${again}`, published ? 'Save anyway' : 'Publish anyway', () => retry({ confirmDuplicate: true }))
    }
    if (res.status === 404 && isEdit)
      return ask(
        'This listing was deleted',
        'Someone deleted this listing while you were editing it. Save what you typed as a new listing? It will get a new listing code.',
        'Save as a new listing',
        o.asNew,
      )
    if (res.code === 'version_conflict') {
      const cur = (res.body as { error?: { current?: ListingJSON } } | null)?.error?.current
      const now = cur && cur.status !== saved?.status ? ` (it is now ${statusWord(cur.status, cur.mode).toLowerCase()})` : ''
      return ask(
        'Someone else changed this listing',
        `It was changed while you were editing it${now}. Saving puts your version of the details over theirs. Its status stays as it is now. Save anyway?`,
        'Save anyway',
        () => retry({ overwrite: true }),
      )
    }
    toast(res.message && res.status !== 0 && res.status < 500 ? res.message : 'That could not be saved. Check your connection and try again.')
  }

  const saveNew = async (publish: boolean, o: { confirmDuplicate?: boolean } = {}) => {
    if (!f) return
    setSaving(true)
    const res = await api<Saved>('/api/listings', 'POST', { ...formBody(f), ...filesBody(files, loadedFiles), publish, ...(o.confirmDuplicate ? { confirmDuplicate: true } : {}) })
    setSaving(false)
    if (res.ok) return finish(res.data.listing, publish ? 'published' : 'draft')
    failed(res, (x) => void saveNew(publish, x), { publishing: publish, asNew: () => {} })
  }

  /** `retry`: what "Save anyway" runs again. Publish passes itself, so a conflict on the way still ends published. */
  const patch = async (o: { overwrite?: boolean; confirmDuplicate?: boolean } = {}, retry: (x: { overwrite?: boolean; confirmDuplicate?: boolean }) => void = (x) => void (published ? saveChanges(x) : saveDraft(false, x))): Promise<ListingJSON | null> => {
    if (!f || !loaded || !saved) return null
    const changes = { ...changedBody(f, loaded), ...filesBody(files, loadedFiles) }
    if (!Object.keys(changes).length) return saved
    const res = await api<Saved>(`/api/listings/${saved.id}`, 'PATCH', { version: saved.version, changes, ...o })
    if (res.ok) {
      const form = formFromListing(res.data.listing)
      setSaved(res.data.listing)
      setLoaded(form)
      setF((p) => (p ? { ...p, placeManual: true } : p))
      setLoadedFiles(files)
      return res.data.listing
    }
    failed(res, retry, { publishing: false, asNew: () => void saveNew(published) })
    return null
  }

  const saveDraft = async (_exit: boolean, o: { overwrite?: boolean } = {}) => {
    if (!f || saving) return
    const c = checkForm(f, { ...ctx, soft: true }, today)
    if (c) return showErr(c.field, c.message)
    if (!isEdit) return saveNew(false)
    setSaving(true)
    const l = await patch(o)
    setSaving(false)
    if (l) finish(l, 'draft')
  }

  /**
   * `o.saved`: the draft as this publish already saved it. "Publish anyway" runs from the render
   * before that save, whose version and loaded form are old: sending the edits again would clash
   * with our own save (issue #79), so it goes straight to publishing.
   */
  const publish = async (o: { confirmDuplicate?: boolean; overwrite?: boolean; saved?: ListingJSON } = {}) => {
    if (!f || saving) return
    const c = checkForm(f, { ...ctx, soft: false }, today)
    if (c) return showErr(c.field, c.message)
    if (!isEdit) return saveNew(true, o)
    setSaving(true)
    // A draft: save the changes first (draft checks), then publish (every check).
    const l = o.saved ?? (await patch(o.overwrite ? { overwrite: true } : {}, (x) => void publish({ ...o, ...x })))
    if (!l) return setSaving(false)
    const res = await api<Saved>(`/api/listings/${l.id}/publish`, 'POST', { version: l.version, ...(o.confirmDuplicate ? { confirmDuplicate: true } : {}) })
    setSaving(false)
    if (res.ok) return finish(res.data.listing, 'published')
    failed(res, (x) => void publish({ ...x, saved: l }), { publishing: true, asNew: () => void saveNew(true) })
  }

  const saveChanges = async (o: { overwrite?: boolean; confirmDuplicate?: boolean } = {}) => {
    if (!f || saving) return
    const c = checkForm(f, ctx, today)
    if (c) return showErr(c.field, c.message)
    setSaving(true)
    const l = await patch(o)
    setSaving(false)
    if (l) finish(l, 'updated')
  }

  // The panel's Publish opens the form on Review and runs its Publish (06a §8.1).
  const autoPublish = useRef(false)
  const publishRef = useRef(publish)
  useEffect(() => {
    publishRef.current = publish
  })
  useEffect(() => {
    if (!saved || autoPublish.current || saved.status !== 'Draft') return
    if (new URLSearchParams(window.location.search).get('publish') !== '1') return
    autoPublish.current = true
    setTimeout(() => void publishRef.current(), 0)
  }, [saved])

  // The browser tab names the listing once it is known (A11Y-001).
  const code = saved?.code
  useEffect(() => {
    if (code) document.title = `Edit ${code} · Zeta Comps`
  }, [code])

  // ----- render -----
  if (gone)
    return (
      <main className="view">
        <div className="empty">
          <strong>That listing is no longer saved.</strong>
          <Link className="link" href="/listings">
            Back to listings
          </Link>
        </div>
      </main>
    )
  if (!f || !done)
    return (
      <main className="view">
        <div className="skelrows" aria-hidden="true">
          <div className="skel" style={{ height: 40, width: 280 }} />
          <div className="skel" style={{ height: 420 }} />
        </div>
      </main>
    )

  const names = stepNames(f.mode)
  const draftish = !published
  const title = isEdit ? (saved?.code ? `Edit ${saved.code}` : 'Edit listing') : 'Add a listing'
  const bannerErr = err && !err.field ? err.message : null

  return (
    <main className="view">
      <div className="lfwrap" ref={top}>
        <div className="lftop">
          <div>
            <h1>{title}</h1>
            <p className="muted">Resale and rentals only. Pre-selling projects are not entered here.</p>
          </div>
          <div className="lftopbtns">
            <button type="button" className="btn ghost" id="lfCancel" onClick={cancel}>
              Cancel
            </button>
            {draftish && (
              <button type="button" className="btn" id="lfSaveExit" disabled={saving || busyFiles} onClick={() => void once(() => saveDraft(true))()}>
                Save and exit
              </button>
            )}
          </div>
        </div>
        <div className="lfwiz">
          <nav className="lfsteps" aria-label="Steps" ref={steps}>
            {STEPS.map((n) => {
              const own = needs.filter((x) => x.step === n)
              const show = visited.has(n) && n !== step
              const amber = show && own.length > 0
              const tick = show && !amber && done[n]
              const sr = n === 7 ? 'Review' : `Step ${n}, ${names[n].name}${tick ? ', done' : ''}${amber ? `, still needs ${own.map((x) => x.label.toLowerCase()).join(', ')}` : ''}`
              return (
                <button key={n} type="button" className={'lfstep' + (n === step ? ' on' : '')} id={`lfs-${n}`} aria-current={n === step ? 'step' : undefined} onClick={() => goStep(n)}>
                  <span className="srl">{sr}</span>
                  <span className={'num' + (tick ? ' done' : amber ? ' need' : '')} aria-hidden="true">
                    {tick ? <Icon name="tick" /> : amber ? '!' : n === 7 ? <Icon name="flag" /> : n}
                  </span>
                  <span className="nm" aria-hidden="true">
                    <span className="long">{names[n].name}</span>
                    <span className="short">{names[n].short}</span>
                    {amber && <small>{stepNeedText(own)}</small>}
                  </span>
                  {n === 6 && <Icon name="lock" className="lock" aria-hidden="true" />}
                </button>
              )
            })}
          </nav>
          <div className="lfmain">
            <FormSteps
              step={step}
              f={f}
              set={set}
              err={err}
              setErr={setErr}
              saved={saved}
              type={type}
              info={info}
              place={place}
              published={published}
              left={left.has(step) || isEdit}
              needs={needs}
              goStep={goStep}
              focusField={focusField}
              onNext={() => step < 7 && goStep((step + 1) as Step)}
              cities={cities}
              files={files}
              setFiles={setFiles}
              mapView={mapView}
              webMove={webMove}
              past={past}
            />
            {bannerErr && (
              <div className="err" role="alert" id="lfBanner">
                {bannerErr}
              </div>
            )}
            <div className="lfbar">
              <span>
                {step > 1 && (
                  <button type="button" className="textbtn lfback" id="lfBack" onClick={() => goStep((step - 1) as Step)}>
                    Back
                  </button>
                )}
              </span>
              <span className="lfbarbtns">
                {step < 7 && (
                  <button type="button" className={'btn' + (draftish ? ' primary' : '')} id="lfNext" onClick={() => goStep((step + 1) as Step)}>
                    Next
                  </button>
                )}
                {step === 7 && draftish && (
                  <button type="button" className="btn" id="lfSaveDraft" disabled={saving || busyFiles} onClick={() => void once(() => saveDraft(false))()}>
                    {isEdit ? 'Save draft' : 'Save as draft'}
                  </button>
                )}
                {step === 7 && draftish && (
                  <button type="button" className="btn primary" id="lfPublish" disabled={saving || busyFiles} onClick={() => void once(() => publish())()}>
                    Publish
                  </button>
                )}
                {published && (
                  <button type="button" className="btn primary" id="lfSave" disabled={saving || busyFiles} onClick={() => void once(() => saveChanges())()}>
                    Save changes
                  </button>
                )}
              </span>
            </div>
          </div>
        </div>
      </div>
    </main>
  )
}
