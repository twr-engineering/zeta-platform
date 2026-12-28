'use client'

import type { Need } from '@/lib/listings/needs'

/** "Still needed to publish", one line each with its link (issue #120 A4): the form's Review step and a draft's panel. */
export function NeedList({ needs, onPick }: { needs: Need[]; onPick: (n: Need) => void }) {
  return (
    <ul className="lfneed">
      {needs.map((n) => (
        <li key={n.field}>
          <span>{n.label}</span>
          <button type="button" className="link" aria-label={n.aria} onClick={() => onPick(n)}>
            {n.verb}
          </button>
        </li>
      ))}
    </ul>
  )
}
