'use client'

import { useSyncExternalStore } from 'react'

const QUERY = '(max-width: 760px)'

/** True at 760 px and under (phones), following resizes and rotation (06a §6). */
export function useNarrow(): boolean {
  return useSyncExternalStore(
    (cb) => {
      const m = window.matchMedia(QUERY)
      m.addEventListener('change', cb)
      return () => m.removeEventListener('change', cb)
    },
    () => window.matchMedia(QUERY).matches,
    () => false,
  )
}
