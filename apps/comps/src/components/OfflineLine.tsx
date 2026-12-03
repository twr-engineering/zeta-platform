'use client'

import { useSyncExternalStore } from 'react'

const subscribe = (fn: () => void) => {
  window.addEventListener('online', fn)
  window.addEventListener('offline', fn)
  return () => {
    window.removeEventListener('online', fn)
    window.removeEventListener('offline', fn)
  }
}

/** The offline line under the top bar (v2 01 §10, 05 §6.16); gone when the connection is back. */
export function OfflineLine() {
  const online = useSyncExternalStore(subscribe, () => navigator.onLine, () => true)
  if (online) return null
  return (
    <div className="offline" role="status" id="offlineLine">
      You are offline. Changes cannot be saved until the connection is back.
    </div>
  )
}
