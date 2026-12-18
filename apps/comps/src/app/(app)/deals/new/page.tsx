import type { Metadata } from 'next'
import { DealScreen } from '@/components/deal/DealScreen'

export const metadata: Metadata = { title: 'Add a closed deal' }

/** Add a closed deal (app PRD §7.4). */
export default function AddDealPage() {
  return <DealScreen />
}
