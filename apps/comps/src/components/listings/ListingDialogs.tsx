'use client'

import { useEffect, useRef, useState, type ReactNode } from 'react'

import { DateField } from '@/components/DateField'
import { InfoButton } from '@/components/Tips'
import { PesoInput } from '@/components/PesoInput'
import type { DealJSON } from '@/lib/data'
import { commas, digits } from '@/lib/deals'
import { peso } from '@/lib/format'
import { checkClose, checkOff, OFF_REASONS, type OffReason } from '@/lib/listings'
import { lName, type LRow } from '@/lib/listings/view'
import { useData } from '@/lib/store'

import { useListingAction, type DialogResult } from './useListingActions'

/** A modal dialog that opens on mount; backdrop click or Escape closes it without saving. */
function Modal({ id, titleId, onClose, children }: { id: string; titleId: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current!
    if (!d.open) d.showModal()
    d.querySelector<HTMLElement>('[data-autofocus]')?.focus()
    return () => d.close()
  }, [])
  return (
    <dialog
      ref={ref}
      id={id}
      className="ldlg"
      aria-labelledby={titleId}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === ref.current) ref.current.close()
      }}
    >
      <div className="dlg">{children}</div>
    </dialog>
  )
}

const PAYMENTS: [string, string][] = [
  ['Cash', 'Cash'],
  ['Bank loan', 'Bank financing'],
  ['Pag-IBIG', 'Pag-IBIG financing'],
  ['In-house or developer financing', 'In-house financing'],
  ['Other', 'Other'],
]
const PROOFS = ['Deed of sale', 'Broker confirmation', 'Other']

/**
 * Mark sold, Mark leased and Add the sold price (06a §8.3): the price, the date, and for sales the
 * mode of payment and how the price is known. Checks run in the browser first (04 §8.3), the
 * server repeats them; the same sale entered by hand offers "Use the deal already saved".
 */
export function CloseDialog({ r, addPrice, onClose }: { r: LRow; addPrice: boolean; onClose: () => void }) {
  const today = useData((s) => s.today)
  const send = useListingAction()
  const l = r.l
  const sale = l.mode === 'Sale'
  const code = lName(l)
  const comps = !!r.city?.usedForComps
  const city = r.city?.name ?? ''
  const [price, setPrice] = useState(addPrice && l.closedPrice ? commas(String(l.closedPrice)) : '')
  const [date, setDate] = useState(addPrice ? (l.closedOn ?? today) : today)
  const [payment, setPayment] = useState(addPrice ? (l.paymentMode ?? '') : '')
  const [proof, setProof] = useState(addPrice ? (l.priceProof ?? '') : '')
  const [err, setErr] = useState<{ message: string; useDeal?: DealJSON } | null>(null)
  const [busy, setBusy] = useState(false)

  const title = addPrice ? `Add the sold price for ${code}` : sale ? `Mark ${code} as sold` : `Mark ${code} as leased`
  const where = `${r.place?.name ?? ''}${l.propertyDetails ? `, ${l.propertyDetails}` : ''}`
  const sub = l.price ? `${where}. ${sale ? 'Asking price' : 'Monthly rent asked'}: ${peso(l.price)}.` : `${where}.`
  const note = !sale
    ? 'Rentals are kept on the listing only. They do not go into the sale comps.'
    : addPrice
      ? comps
        ? 'With the sold price, this sale is added to the closed deals and feeds Market rates and the CMA.'
        : `${city} is not used for comps yet, so the sold price stays on the listing only.`
      : comps
        ? 'With a sold price, this sale is added to the closed deals automatically and feeds Market rates and the CMA. Without one, the listing is still marked sold but stays out of the comps.'
        : `${city} is not used for comps yet, so this sale stays on the listing only.`
  const placeholder = addPrice ? 'Such as 11,500,000' : sale ? 'Leave blank if you are not sure' : l.price ? `Such as ${commas(String(l.price))}` : 'Such as 35,000'
  const typed = digits(price)
  const hasPrice = Number.isFinite(typed) && typed > 0

  const toastFor = (out: { deal?: DealJSON | null }) => {
    if (addPrice) return out.deal ? `Sold price added to ${code}, and the sale is in the closed deals` : `Sold price added to ${code}`
    if (!sale) return `${code} marked leased`
    return out.deal ? `${code} marked sold and added to the closed deals` : `${code} marked sold`
  }

  const finish = (res: DialogResult) => {
    setBusy(false)
    if (res.ok) return onClose()
    setErr({ message: res.message, useDeal: res.useDeal })
  }

  const submit = async () => {
    if (busy) return
    const c = checkClose({
      action: addPrice ? 'addPrice' : 'close',
      mode: l.mode,
      form: r.info.form,
      date,
      price,
      today,
      dateListed: l.dateListed ?? '',
      makesDeal: sale && comps,
      area: l.area,
      hasPin: l.lat !== null && l.lng !== null,
      asking: l.price,
      sameSale: null,
    })
    if (c) return setErr({ message: c.message })
    setBusy(true)
    const body: Record<string, unknown> = { price: hasPrice ? typed : null, date }
    if (sale) body.paymentMode = payment || null
    if (sale && !addPrice) body.priceProof = proof || null
    finish(await send(l, addPrice ? 'sold-price' : 'close', body, toastFor))
  }

  const takeDeal = async (deal: DealJSON) => {
    if (busy) return
    setBusy(true)
    finish(await send(l, 'use-existing-deal', { dealId: deal.id, paymentMode: payment || null, priceProof: proof || null }, () => `${code} marked sold and added to the closed deals`))
  }

  return (
    <Modal id="closeDlg" titleId="closeT" onClose={onClose}>
      <div>
        <h3 id="closeT">{title}</h3>
        <p className="muted" style={{ marginTop: 6 }}>
          {sub}
        </p>
      </div>
      <form
        className="ldform"
        onSubmit={(e) => {
          e.preventDefault()
          void submit()
        }}
        onInput={() => setErr(null)}
      >
        <div className="fld">
          <span className="fldlab" id="cdPriceL">
            {sale ? 'Sold price (₱)' : 'Monthly rent agreed (₱)'}
            {sale && !addPrice && <InfoButton tip="listingSold" />}
          </span>
          <PesoInput data-autofocus id="cdPrice" aria-labelledby="cdPriceL" placeholder={placeholder} value={price} onChange={(v) => { setPrice(v); setErr(null) }} />
        </div>
        <div className="fld">
          <span className="fldlab" id="cdDateL">
            {sale ? 'Date sold' : 'Date leased'}
          </span>
          <DateField id="cdDate" labelledBy="cdDateL" value={date} min="2000-01-01" max={today} onChange={(v) => { setDate(v); setErr(null) }} />
        </div>
        {sale && (
          <div className="fld">
            <label className="fldlab" htmlFor="cdPay">
              Mode of payment
            </label>
            <select id="cdPay" value={payment} onChange={(e) => setPayment(e.target.value)}>
              <option value="">Select</option>
              {PAYMENTS.map(([v, t]) => (
                <option key={v} value={v}>
                  {t}
                </option>
              ))}
            </select>
          </div>
        )}
        {sale && !addPrice && (
          <div className="fld">
            <label className="fldlab" htmlFor="cdProof">
              How do you know the price?
            </label>
            <select id="cdProof" value={proof} onChange={(e) => setProof(e.target.value)}>
              <option value="">Select</option>
              {PROOFS.map((v) => (
                <option key={v} value={v}>
                  {v}
                </option>
              ))}
            </select>
          </div>
        )}
        <p className="ldnote">{note}</p>
        {err && (
          <div className="err" role="alert" id="cdErr">
            {err.message}
            {err.useDeal && (
              <div style={{ marginTop: 8 }}>
                <button type="button" className="btn" id="cdUseDeal" disabled={busy} onClick={() => void takeDeal(err.useDeal!)}>
                  Use the deal already saved
                </button>
              </div>
            )}
          </div>
        )}
        <div className="dlgacts">
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn primary" id="cdSave" disabled={busy}>
            {addPrice ? 'Add the sold price' : sale ? 'Mark as sold' : 'Mark as leased'}
          </button>
        </div>
      </form>
    </Modal>
  )
}

const REASONS: OffReason[] = ['Withdrawn by seller', 'Agreement expired', 'Sold or leased by others', 'Other']

/** Take off the market (06a §8.5). */
export function TakeOffDialog({ r, onClose }: { r: LRow; onClose: () => void }) {
  const today = useData((s) => s.today)
  const send = useListingAction()
  const l = r.l
  const code = lName(l)
  const ended = !!l.agreementEndsOn && l.agreementEndsOn < today
  const [reason, setReason] = useState<OffReason>(ended ? 'Agreement expired' : 'Withdrawn by seller')
  const [date, setDate] = useState(today)
  const [note, setNote] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const submit = async () => {
    if (busy) return
    const c = checkOff({ date, today, dateListed: l.dateListed ?? '' })
    if (c) return setErr(c.message)
    setBusy(true)
    const res = await send(l, 'take-off', { reason, date, note: note.trim() || null }, () => `${code} taken off the market`)
    setBusy(false)
    if (res.ok) onClose()
    else setErr(res.message)
  }

  return (
    <Modal id="offDlg" titleId="offT" onClose={onClose}>
      <div>
        <h3 id="offT">Take {code} off the market</h3>
        <p className="muted" style={{ marginTop: 6 }}>
          It leaves the active list. You can put it back on the market later.
        </p>
      </div>
      <form
        className="ldform"
        onSubmit={(e) => {
          e.preventDefault()
          void submit()
        }}
      >
        <fieldset className="fld">
          <legend className="fldlab">Why</legend>
          <div className="choicecards">
            {REASONS.map((v) => (
              <label key={v} className={'choicecard' + (reason === v ? ' on' : '')}>
                <input type="radio" name="offReason" value={v} checked={reason === v} onChange={() => { setReason(v); setErr(null) }} />
                <span>
                  <strong>{OFF_REASONS[v].dialog}</strong>
                  {v === 'Sold or leased by others' && <small>Its price is not known, so it is not added to the comps.</small>}
                </span>
              </label>
            ))}
          </div>
        </fieldset>
        <div className="fld">
          <span className="fldlab" id="odDateL">
            Date
          </span>
          <DateField id="odDate" labelledBy="odDateL" value={date} max={today} onChange={(v) => { setDate(v); setErr(null) }} />
        </div>
        <div className="fld">
          <label className="fldlab" htmlFor="odNote">
            Note, optional
          </label>
          <input id="odNote" maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} />
        </div>
        {err && (
          <div className="err" role="alert">
            {err}
          </div>
        )}
        <div className="dlgacts">
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn primary" id="odSave" disabled={busy}>
            Take off the market
          </button>
        </div>
      </form>
    </Modal>
  )
}
