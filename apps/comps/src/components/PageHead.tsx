import type { ReactNode } from 'react'

/** Page head (app PRD §6.1): one h1 per page (A11Y-003), subtitle in --muted where a screen has one. */
export function PageHead({ title, sub, after }: { title: string; sub?: string | null; after?: ReactNode }) {
  return (
    <div className="pagehead">
      <h1>
        {title}
        {after}
      </h1>
      {sub && <p>{sub}</p>}
    </div>
  )
}
