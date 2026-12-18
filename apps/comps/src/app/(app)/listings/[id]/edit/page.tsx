import type { Metadata } from 'next'
import { ListingForm } from '@/components/listing/ListingForm'

export const metadata: Metadata = { title: 'Edit listing' }

/** Edit a listing (v2 PRD 06b); an id that is not a number shows "That listing is no longer saved." */
export default async function EditListingPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const n = /^\d+$/.test(id) ? Number(id) : -1
  return <ListingForm id={n} />
}
