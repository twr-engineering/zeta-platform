'use client'

import { useEffect } from 'react'

import { useData } from '@/lib/store'

const EVERY_MS = 30_000

/** Milliseconds to the next Manila midnight (UTC+8, no daylight saving), plus a second. */
const toManilaMidnight = () => {
  const now = Date.now()
  const day = 86_400_000
  const manila = now + 8 * 3_600_000
  return day - (manila % day) + 1000
}

/**
 * Starts the one GET /api/bootstrap for the browser tab (app PRD §5.3, §14.5), then keeps it fresh
 * with GET /api/sync (v2 part 03 §3): every 30 seconds while the tab is visible, on focus, when the
 * connection comes back, and at Manila midnight (for the new day).
 */
export function DataLoader() {
  useEffect(() => {
    if (useData.getState().user === null) void useData.getState().load()
    const sync = () => void useData.getState().sync()
    const tick = setInterval(() => {
      if (document.visibilityState === 'visible') sync()
    }, EVERY_MS)
    let midnight: ReturnType<typeof setTimeout>
    const atMidnight = () => {
      midnight = setTimeout(() => {
        sync()
        atMidnight()
      }, toManilaMidnight())
    }
    atMidnight()
    const onVisible = () => document.visibilityState === 'visible' && sync()
    window.addEventListener('focus', sync)
    window.addEventListener('online', sync)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      clearInterval(tick)
      clearTimeout(midnight)
      window.removeEventListener('focus', sync)
      window.removeEventListener('online', sync)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [])
  return null
}
