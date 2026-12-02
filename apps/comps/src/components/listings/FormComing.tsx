import Link from 'next/link'

import { PageHead } from '@/components/PageHead'

/**
 * Stands in for the listing form until L7 (PLATFORM.md P36): Add, Edit, Fix and Publish already
 * point here, so the links do not change when the form arrives.
 */
export function FormComing({ title }: { title: string }) {
  return (
    <main className="view">
      <PageHead title={title} sub="The listing form is coming in the next update. Listings can be viewed and their status changed from the Listings screen." />
      <p style={{ paddingTop: 16 }}>
        <Link className="btn" href="/listings">
          Back to listings
        </Link>
      </p>
    </main>
  )
}
