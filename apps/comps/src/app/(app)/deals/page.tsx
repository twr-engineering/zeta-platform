import type { Metadata } from 'next'
import { DealsScreen } from '@/components/deals/DealsScreen'
import { PageHead } from '@/components/PageHead'
import { PAGE_HEADS } from '@/lib/copy'

export const metadata: Metadata = { title: 'Closed deals' }

/** Closed deals (app PRD §7.1), with its title on the page (issue #120 B1). */
export default function DealsPage() {
  return (
    <main className="view">
      <PageHead title={PAGE_HEADS.deals.title} />
      <DealsScreen />
    </main>
  )
}
