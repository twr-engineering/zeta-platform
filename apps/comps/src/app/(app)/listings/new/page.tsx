import type { Metadata } from 'next'
import { ListingForm } from '@/components/listing/ListingForm'

export const metadata: Metadata = { title: 'Add a listing' }

/** Add a listing (v2 PRD 06b). */
export default function AddListingPage() {
  return <ListingForm id={null} />
}
