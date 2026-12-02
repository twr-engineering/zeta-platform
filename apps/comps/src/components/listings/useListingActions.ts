'use client'

import { useCallback } from 'react'

import { useConfirm } from '@/components/Confirm'
import { useToast } from '@/components/Toast'
import type { DealJSON } from '@/lib/data'
import type { ListingJSON } from '@/lib/data-listings'
import { lName } from '@/lib/listings/view'
import { api, useData, type ApiResult } from '@/lib/store'

export const SAVE_FAILED = 'That could not be saved. Check your connection and try again.'
export const DELETED_ELSEWHERE = 'That listing was deleted by someone else.'

type Out = { listing: ListingJSON; deal?: DealJSON | null; deletedDealId?: number | null }

/** What a dialog shows after a refused send: its message, and for the same sale the deal to use. */
export type DialogResult = { ok: true } | { ok: false; message: string; useDeal?: DealJSON }

/** Takes the fresh copy after a refusal: the listing as saved now, or gone. */
export async function reloadListing(id: number) {
  const res = await api<{ listing: ListingJSON }>(`/api/listings/${id}`, 'GET')
  const s = useData.getState()
  if (res.ok) s.upsertListing(res.data.listing)
  else if (res.status === 404) {
    s.removeListing(id)
    if (s.selListing === id) s.setSelListing(null)
  }
}

/**
 * Sends one status action (06a §8): `POST /api/listings/{id}/{action}` with the version. Success
 * puts the answer in the store (and the closed deal it made or removed) and shows `toast(out)`.
 * A refusal (status changed, version, deleted) closes the dialog with the server's message and
 * takes the fresh copy; a check failure goes back to the dialog; anything else is "could not be saved".
 */
export function useListingAction() {
  const toast = useToast()
  return useCallback(
    async (l: ListingJSON, action: string, body: Record<string, unknown>, done: (out: Out) => string): Promise<DialogResult> => {
      const res: ApiResult<Out> = await api<Out>(`/api/listings/${l.id}/${action}`, 'POST', { version: l.version, ...body })
      const s = useData.getState()
      if (res.ok) {
        s.upsertListing(res.data.listing)
        if (res.data.deal) s.upsertDeal(res.data.deal)
        if (res.data.deletedDealId) s.removeDeal(res.data.deletedDealId)
        toast(done(res.data))
        return { ok: true }
      }
      if (res.code === 'validation') return { ok: false, message: res.message ?? SAVE_FAILED }
      if (res.code === 'sale_already_entered') {
        const deal = (res.body as { deal?: DealJSON } | null)?.deal
        return { ok: false, message: res.message ?? SAVE_FAILED, useDeal: deal }
      }
      if (res.status === 404) {
        toast(DELETED_ELSEWHERE)
        await reloadListing(l.id)
        return { ok: true }
      }
      if (res.code === 'status_changed' || res.code === 'version_conflict' || res.status === 409) {
        toast(res.message ?? `${lName(l)} was changed by someone else. Open it again to check.`)
        await reloadListing(l.id)
        return { ok: true }
      }
      toast(SAVE_FAILED)
      return { ok: true }
    },
    [toast],
  )
}

/** Delete with Undo (06a §8.8). */
export function useDeleteListing() {
  const ask = useConfirm()
  const toast = useToast()
  return useCallback(
    (l: ListingJSON, place: string) => {
      const live = l.status === 'Active' || l.status === 'Reserved'
      const body = `${place}${l.propertyDetails ? `, ${l.propertyDetails}` : ''}. ${l.liveDealId ? 'Its closed deal stays in the comps. ' : ''}It will be removed for everyone.${live ? " If it's a real listing that's no longer selling, use Take off the market instead." : ''}`
      ask(`Delete ${lName(l)}?`, body, 'Delete listing', async () => {
        const res = await api<{ id: number }>(`/api/listings/${l.id}`, 'DELETE')
        if (!res.ok) {
          if (res.status === 404) {
            toast(DELETED_ELSEWHERE)
            return reloadListing(l.id)
          }
          return toast('Could not delete the listing')
        }
        const s = useData.getState()
        s.removeListing(l.id)
        if (s.selListing === l.id) s.setSelListing(null)
        toast('Listing deleted', 'Undo', async () => {
          const back = await api<{ listing: ListingJSON }>(`/api/listings/${l.id}/restore`, 'POST')
          if (!back.ok) return toast('Could not restore the listing')
          useData.getState().upsertListing(back.data.listing)
          useData.getState().setSelListing(l.id)
          toast('Listing restored')
        })
      })
    },
    [ask, toast],
  )
}
