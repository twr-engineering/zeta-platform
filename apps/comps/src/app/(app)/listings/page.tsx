import type { Metadata } from 'next'
import { ListingsScreen } from '@/components/listings/ListingsScreen'

export const metadata: Metadata = { title: 'Listings' }

/** Listings (v2 PRD 06a). */
export default function ListingsPage() {
  return (
    <main className="view lview">
      <ListingsScreen />
    </main>
  )
}
