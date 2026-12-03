'use client'

import { useRouter } from 'next/navigation'
import { useRef, useState } from 'react'

import { useConfirm } from '@/components/Confirm'
import { Icon, type IconName } from '@/components/Icon'
import { InfoButton } from '@/components/Tips'
import { useToast } from '@/components/Toast'
import type { HistoryJSON, ListingJSON } from '@/lib/data-listings'
import type { DocumentJSON, PanelOut } from '@/lib/data-files'
import { FILE_COPY, MAX_BYTES, type DocSlot } from '@/lib/files'
import { distanceLabel, fmtDate, fmtMonth, peso } from '@/lib/format'
import { areaWord, commText, compsLine, pcChip, phoneRead, phoneSaved, priceCheck, socShown, type Platform } from '@/lib/listings'
import { historyLines, lName, overviewRows, type LRow } from '@/lib/listings/view'
import { months } from '@/lib/filters'
import { MIN_DEALS, metres } from '@/lib/stats'
import { api, useCompsDeals, useData } from '@/lib/store'

import { cmaFromListing } from './cmaFromListing'
import { DELETED_ELSEWHERE, SAVE_FAILED, reloadListing, useListingAction } from './useListingActions'

function EmptyCard({ icon, title, line }: { icon: IconName; title: string; line: string }) {
  return (
    <div className="lempty">
      <Icon name={icon} />
      <div>
        <strong>{title}</strong>
        <p>{line}</p>
      </div>
    </div>
  )
}

function TeamOnly() {
  return (
    <span className="team">
      <Icon name="lock" />
      Team only
      <InfoButton tip="teamonly" />
    </span>
  )
}

// ---------- Overview ----------

export function OverviewTab({ r, onAddPrice }: { r: LRow; onAddPrice: () => void }) {
  const today = useData((s) => s.today)
  const router = useRouter()
  const send = useListingAction()
  const toast = useToast()
  const rows = overviewRows(r, today)
  const l = r.l
  const comps = compsLine(l, { liveDeal: !!l.liveDealId, compsCity: !!r.city?.usedForComps, city: r.city?.name ?? '' })
  const code = lName(l)

  const addToComps = async () => {
    if (!(l.area && l.area >= 10)) return toast(`Add the ${areaWord(r.info.form)} area to the listing first, so the closed deal has a price per sqm.`)
    if (l.lat === null || l.lng === null) return toast('Add the map pin to the listing first, so the closed deal can be found as a comp.')
    const res = await send(l, 'add-to-comps', {}, () => `${code} added to the closed deals`)
    if (!res.ok) toast(res.message)
  }
  const seeDeal = () => {
    const s = useData.getState()
    s.clearFilters()
    s.setQuery('')
    s.setSelDeal(l.liveDealId)
    router.push('/deals')
  }

  return (
    <>
      <dl className="kv dpkv lpkv">
        {rows.map((x) => (
          <div key={x.label}>
            <dt>{x.label}</dt>
            <dd>{x.value}</dd>
          </div>
        ))}
      </dl>
      {l.description && (
        <section className="dpsec">
          <h3>Description</h3>
          <p className="lpdesc">{l.description}</p>
        </section>
      )}
      {comps && (
        <section className="dpsec" id="lpComps">
          <h3>Comps</h3>
          <p>
            {comps.text}{' '}
            {comps.link === 'seeDeal' && (
              <button type="button" className="link" onClick={seeDeal}>
                See the closed deal
              </button>
            )}
            {comps.link === 'addPrice' && (
              <button type="button" className="link" onClick={onAddPrice}>
                Add the sold price
              </button>
            )}
            {comps.link === 'addToComps' && (
              <button type="button" className="link" onClick={() => void addToComps()}>
                Add to the comps
              </button>
            )}
          </p>
        </section>
      )}
    </>
  )
}

// ---------- Price check ----------

export function PriceCheckTab({ r }: { r: LRow }) {
  const deals = useCompsDeals()
  const today = useData((s) => s.today)
  const router = useRouter()
  const toast = useToast()
  const l = r.l
  const place = r.place?.name ?? ''
  const typeName = (r.type?.name ?? '').toLowerCase()
  const open = () => {
    const s = useData.getState()
    s.setCma(cmaFromListing(r))
    s.setSelListing(null)
    router.push('/cma')
    toast(`CMA filled in from ${lName(l)}`)
  }
  const cta = (
    <div className="lpcma">
      <button type="button" className="btn primary" id="lpCma" onClick={open}>
        Open in the CMA
      </button>
      <p className="muted">The CMA opens with this property filled in, so you can adjust the distance, period and similar-property rules.</p>
    </div>
  )

  if (l.mode === 'Rent') return <EmptyCard icon="chart" title="No price check for rentals" line="Price checks compare asking prices with sold resale deals." />
  if (!r.city?.usedForComps) return <EmptyCard icon="chart" title={`No comps for ${r.city?.name ?? 'this city'} yet`} line="Turn the city on in Settings once there are enough sales to compare." />

  let head
  if (!l.area || !l.price) {
    const title = !l.area && !l.price ? 'Add the size and asking price' : !l.price ? 'Add the asking price' : `Add the ${areaWord(r.info.form)} area`
    head = <EmptyCard icon="chart" title={title} line="Then this listing can be compared with what sold nearby." />
  } else {
    // A sold listing is compared on its asking price, as before it sold.
    const pc = priceCheck({ ...l, status: l.status === 'Closed' ? 'Active' : l.status }, deals, { compsCity: true, today })
    if (!pc || pc.med === undefined) {
      const n = pc?.n ?? 0
      head = (
        <EmptyCard
          icon="chart"
          title="Not enough sales to compare yet"
          line={
            n === 0
              ? `No closed ${typeName} deals in ${place} in the last 24 months. A middle price needs at least ${MIN_DEALS}.`
              : `Only ${n} closed ${typeName} deal${n === 1 ? '' : 's'} in ${place} in the last 24 months. A middle price needs at least ${MIN_DEALS}.`
          }
        />
      )
    } else {
      const chip = pcChip(pc)
      head = (
        <>
          <div className="lpcheck">
            <div>
              <span className="muted">This listing</span>
              <strong>{peso(l.price / l.area)} / sqm</strong>
            </div>
            <div>
              <span className="muted">Middle sold price here</span>
              <strong>{peso(pc.med)} / sqm</strong>
              <small className="muted">
                {pc.n} {typeName} deals in {place}, last 24 months
              </small>
            </div>
          </div>
          {chip && <span className={`pcchip ${chip.startsWith('▲') ? 'up' : chip.startsWith('▼') ? 'down' : ''}`}>{chip}</span>}
        </>
      )
    }
  }

  let near = null
  if (l.lat !== null && l.lng !== null) {
    const at = { lat: l.lat, lng: l.lng }
    const peers = deals
      .filter((d) => d.type.id === l.typeId && d.listingId !== l.id && months(d.date, today) <= 24)
      .map((d) => ({ d, m: metres(at, d) }))
      .filter((x) => x.m <= 1000)
      .sort((a, b) => a.m - b.m)
    if (peers.length)
      near = (
        <section className="dpsec">
          <h3>Closest sold {typeName}s within 1 km</h3>
          <ul className="lpnear">
            {peers.slice(0, 5).map(({ d, m }) => (
              <li key={d.id}>
                <span className="m">{distanceLabel(Math.round(m))}</span>
                <span className="w">
                  {[d.location.name, d.details, fmtMonth(d.date)].filter(Boolean).join(' · ')}
                </span>
                <strong>{peso(d.pp)}</strong>
              </li>
            ))}
          </ul>
          {peers.length > 5 && <p className="muted">And {peers.length - 5} more within 1 km.</p>}
        </section>
      )
  }

  return (
    <>
      {head}
      {near}
      {cta}
    </>
  )
}

// ---------- Agreement ----------

const SLOTS: [DocSlot, string][] = [
  ['agreement', 'Listing agreement'],
  ['title', 'Title (TCT or CCT)'],
  ['taxdec', 'Tax declaration'],
  ['plan', 'Sketch plan'],
]

export function AgreementTab({ r, documents, onDetail }: { r: LRow; documents: DocumentJSON[] | null; onDetail: (x: PanelOut) => void }) {
  const l = r.l
  const rent = l.mode === 'Rent'
  const end = l.agreementType ? (l.agreementEndsOn ? fmtDate(l.agreementEndsOn) : 'No end date') : l.agreementEndsOn ? fmtDate(l.agreementEndsOn) : null
  const agreement: [string, string | null][] = [
    ['Agreement type', l.agreementType],
    ['Date signed', l.agreementSignedOn ? fmtDate(l.agreementSignedOn) : null],
    ['End date', end],
    ['Commission', commText(l.mode, l.commissionType as 'Rate' | 'Fixed' | null, l.commissionValue, l.price) || null],
  ]
  const shownAg = agreement.filter((x): x is [string, string] => !!x[1])
  const phone = l.sellerPhone ? phoneSaved(phoneRead(l.sellerPhone, l.sellerPhoneCountry as never)) || l.sellerPhone : null
  const social = l.sellerSocial ? { ...l.sellerSocial, platform: l.sellerSocial.platform as Platform } : null
  const hasSeller = !!(l.sellerName || phone || l.sellerEmail || social)
  return (
    <>
      <section className="dpsec">
        <h3 className="lph3">
          Agreement <TeamOnly />
        </h3>
        {shownAg.length ? (
          <dl className="kv dpkv">
            {shownAg.map(([k, v]) => (
              <div key={k}>
                <dt>{k}</dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>
        ) : (
          <EmptyCard icon="document" title="No agreement details yet" line="The agreement type, its dates and the commission show here once added in Edit." />
        )}
      </section>
      <section className="dpsec">
        <h3 className="lph3">
          {rent ? 'Owner' : 'Seller'} <TeamOnly />
        </h3>
        {hasSeller ? (
          <dl className="kv dpkv">
            {l.sellerName && (
              <div>
                <dt>Name</dt>
                <dd>{l.sellerName}</dd>
              </div>
            )}
            {phone && (
              <div>
                <dt>Mobile</dt>
                <dd>{phone}</dd>
              </div>
            )}
            {l.sellerEmail && (
              <div>
                <dt>Email</dt>
                <dd className="wrapany">{l.sellerEmail}</dd>
              </div>
            )}
            {social && (
              <div>
                <dt>Social media</dt>
                <dd>
                  {social.url ? (
                    <a className="link" href={social.url} target="_blank" rel="noopener noreferrer">
                      {socShown(social)}
                      <span className="srl"> (opens in a new tab)</span>
                    </a>
                  ) : (
                    socShown(social)
                  )}
                </dd>
              </div>
            )}
          </dl>
        ) : (
          <EmptyCard
            icon="person"
            title={rent ? 'No owner details yet' : 'No seller details yet'}
            line={`The ${rent ? "owner's" : "seller's"} name, mobile, email and social media show here once added in Edit.`}
          />
        )}
        {l.teamNotes && <p className="muted lpnotes">{l.teamNotes}</p>}
      </section>
      <section className="dpsec">
        <h3 className="lph3">
          Documents <TeamOnly />
        </h3>
        <Documents l={l} documents={documents} onDetail={onDetail} />
      </section>
    </>
  )
}

/** The document slots (06a §7.3, §8.7, 05 §6.14): upload through a signed link, confirm, then attach. */
function Documents({ l, documents, onDetail }: { l: ListingJSON; documents: DocumentJSON[] | null; onDetail: (x: PanelOut) => void }) {
  const toast = useToast()
  const ask = useConfirm()
  const input = useRef<HTMLInputElement>(null)
  const [slot, setSlot] = useState<DocSlot>('agreement')
  const [busy, setBusy] = useState(false)
  const code = lName(l)

  if (documents === null)
    return (
      <div className="skelrows" aria-hidden="true">
        <div className="skel" style={{ height: 160 }} />
      </div>
    )

  const pick = (s: DocSlot) => {
    setSlot(s)
    input.current?.click()
  }

  const upload = async (files: File[]) => {
    const big = files.filter((f) => f.size > MAX_BYTES.document)
    const ok = files.filter((f) => f.size <= MAX_BYTES.document && f.size > 0)
    if (!ok.length) {
      if (big.length) toast(big.length === 1 ? FILE_COPY.tooLarge(big[0].name, 'document') : `${big.length} files are over 20 MB and were left out.`)
      return
    }
    setBusy(true)
    const ids: { uploadId: string; slot: DocSlot }[] = []
    for (const f of ok) {
      const start = await api<{ uploadId: string; uploadUrl: string }>('/api/uploads', 'POST', { kind: 'document', fileName: f.name, bytes: f.size, contentType: f.type || null })
      if (!start.ok) {
        setBusy(false)
        return toast(start.status === 503 ? FILE_COPY.storageOff : (start.message ?? SAVE_FAILED))
      }
      try {
        const put = await fetch(start.data.uploadUrl, { method: 'PUT', body: f })
        if (!put.ok) throw new Error(String(put.status))
      } catch {
        setBusy(false)
        return toast(FILE_COPY.notUploaded)
      }
      const conf = await api(`/api/uploads/${start.data.uploadId}/confirm`, 'POST')
      if (!conf.ok) {
        setBusy(false)
        return toast(conf.message ?? FILE_COPY.notUploaded)
      }
      ids.push({ uploadId: start.data.uploadId, slot })
    }
    const res = await api<PanelOut>(`/api/listings/${l.id}/documents`, 'POST', { version: l.version, add: ids })
    setBusy(false)
    if (!res.ok) {
      if (res.status === 404) return toast(DELETED_ELSEWHERE)
      if (res.status === 409) {
        await reloadListing(l.id)
        return toast(res.message ?? `${code} was changed by someone else. Open it again to check.`)
      }
      return toast(res.message ?? SAVE_FAILED)
    }
    useData.getState().upsertListing(res.data.listing)
    onDetail(res.data)
    const names = ok.map((f) => f.name)
    const up = FILE_COPY.uploaded(names)
    if (!big.length) return toast(up)
    toast(
      names.length === 1 && big.length === 1
        ? `${up}. ${big[0].name} is over 20 MB and was left out.`
        : `${up}. ${big.length} file${big.length === 1 ? ' is' : 's are'} over 20 MB and ${big.length === 1 ? 'was' : 'were'} left out.`,
    )
  }

  const remove = (doc: DocumentJSON) =>
    ask('Remove this file?', `${doc.fileName} is removed from ${code}.`, 'Remove file', async () => {
      const res = await api<PanelOut>(`/api/listings/${l.id}/documents/${doc.id}?version=${l.version}`, 'DELETE')
      if (!res.ok) {
        if (res.status === 409) await reloadListing(l.id)
        return toast(res.status === 404 ? DELETED_ELSEWHERE : (res.message ?? SAVE_FAILED))
      }
      useData.getState().upsertListing(res.data.listing)
      onDetail(res.data)
      toast(`Removed ${doc.fileName}`)
    })

  const openDoc = async (doc: DocumentJSON) => {
    // Opened before the request so the browser does not block it as a pop-up.
    const w = window.open('about:blank', '_blank')
    const res = await api<{ url: string }>(`/api/listings/${l.id}/documents/${doc.id}/link`, 'GET')
    if (!res.ok || !w) {
      w?.close()
      return toast(res.ok ? SAVE_FAILED : (res.message ?? SAVE_FAILED))
    }
    w.opener = null
    w.location.href = res.data.url
  }

  const slots = [...SLOTS, ...(documents.some((d) => d.slot === 'other') ? ([['other', 'Other']] as [DocSlot, string][]) : [])]
  return (
    <>
      <ul className="ldslots">
        {slots.map(([s, name]) => {
          const files = documents.filter((d) => d.slot === s)
          return (
            <li key={s} data-slot={s}>
              <span className={'ldst' + (files.length ? ' done' : '')} aria-hidden="true">
                {files.length ? '✓' : ''}
              </span>
              <div className="ldname">
                <span className="n">
                  {name}
                  {s === 'agreement' && !files.length && (
                    <span className="ldwarn" title="Attach the signed copy before marketing the listing">
                      Not attached yet
                    </span>
                  )}
                </span>
                {files.map((f) => (
                  <span key={f.id} className="ldfile">
                    <button type="button" className="link ldopen" title={f.fileName} onClick={() => void openDoc(f)}>
                      {f.fileName}
                    </button>
                    <span className="muted">{fmtDate(f.uploadedOn)}</span>
                    <button type="button" className="ldx" aria-label={`Remove ${f.fileName}`} onClick={() => remove(f)}>
                      &times;
                    </button>
                  </span>
                ))}
              </div>
              <button type="button" className="link ldup" disabled={busy} onClick={() => pick(s)}>
                {files.length ? 'Add' : 'Upload'}
              </button>
            </li>
          )
        })}
      </ul>
      <button type="button" className="link ldanother" disabled={busy} onClick={() => pick('other')}>
        + Add another document
      </button>
      <input
        ref={input}
        type="file"
        multiple
        hidden
        data-testid="docInput"
        onChange={(e) => {
          const files = [...(e.target.files ?? [])]
          e.target.value = ''
          if (files.length) void upload(files)
        }}
      />
    </>
  )
}

// ---------- History ----------

export function HistoryTab({ l, history }: { l: ListingJSON; history: HistoryJSON[] | null }) {
  if (history === null)
    return (
      <div className="skelrows" aria-hidden="true">
        {[0, 1, 2].map((i) => (
          <div key={i} className="skel" style={{ height: 22 }} />
        ))}
      </div>
    )
  const lines = historyLines(l, history)
  if (!lines.length) return <EmptyCard icon="clock" title="No changes yet" line="Status and price changes, sales and uploads show here as they happen." />
  return (
    <ul className="lphist">
      {lines.map((h) => (
        <li key={h.key}>
          <span className="d">{h.date}</span>
          <span>{h.text}</span>
        </li>
      ))}
    </ul>
  )
}
