/**
 * The app's calendar (v2 05 §6.3): plain ISO day strings ("2026-11-26") in, ISO out, so it never
 * meets a time zone. Weeks start on Sunday.
 */
export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'] as const
export const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const

const ms = (iso: string) => Date.parse(`${iso}T00:00:00Z`)
const iso = (t: number) => new Date(t).toISOString().slice(0, 10)

/** A real day: "2026-13-45" has no time at all, and "2026-02-31" rolls over to another day. */
export const isISODate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(ms(s)) && iso(ms(s)) === s
export const addDays = (d: string, n: number) => iso(ms(d) + n * 86_400_000)
export const weekday = (d: string) => new Date(ms(d)).getUTCDay()

/** Move by months, keeping the day where it fits (31 Jan + 1 month = 28 or 29 Feb). */
export function addMonths(d: string, n: number): string {
  const [y, m, day] = d.split('-').map(Number)
  const t = y * 12 + (m - 1) + n
  const ny = Math.floor(t / 12)
  const nm = (t % 12) + 1
  const last = new Date(Date.UTC(ny, nm, 0)).getUTCDate()
  return `${String(ny).padStart(4, '0')}-${String(nm).padStart(2, '0')}-${String(Math.min(day, last)).padStart(2, '0')}`
}

/** The 6 × 7 days shown for a month (from the Sunday on or before the 1st). */
export function monthGrid(year: number, month: number): string[] {
  const first = `${year}-${String(month + 1).padStart(2, '0')}-01`
  const start = addDays(first, -weekday(first))
  return Array.from({ length: 42 }, (_, i) => addDays(start, i))
}

export const clampDay = (d: string, min: string, max: string) => (d < min ? min : d > max ? max : d)

/** The screen reader name of a day: "Thursday, 26 November 2026". */
export const dayName = (d: string) => {
  const [y, m, day] = d.split('-').map(Number)
  return `${DAYS[weekday(d)]}, ${day} ${MONTHS[m - 1]} ${y}`
}

/** With no range set: 1 Jan 1990 to 31 Dec of 10 years ahead (v2 05 §6.3). */
export const defaultRange = (today: string) => ({ min: '1990-01-01', max: `${Number(today.slice(0, 4)) + 10}-12-31` })
