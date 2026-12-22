/** Small CSV reader and writer for the import's place list and report (opens in Excel and Sheets). */
export type Row = Record<string, string>

// Text that starts like a formula would run when the file is opened in a spreadsheet, so it gets a
// tab in front (as `csvCell` in apps/commission does). Reading the file takes that tab off again.
const FORMULA = /^[=+\-@\t\r]/
const GUARDED = /^\t(?=[=+\-@\t\r])/

export function toCsv(columns: string[], rows: Record<string, unknown>[]): string {
  const cell = (v: unknown) => {
    const raw = v === null || v === undefined ? '' : String(v)
    const s = typeof v === 'string' && FORMULA.test(raw) ? `\t${raw}` : raw
    return /[",\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s
  }
  return `\uFEFF${[columns, ...rows.map((r) => columns.map((c) => r[c]))].map((r) => r.map(cell).join(',')).join('\r\n')}\r\n`
}

export function fromCsv(input: string): Row[] {
  const rows: string[][] = [[]]
  let cell = ''
  let quoted = false
  const s = input.replace(/^\uFEFF/, '')
  for (let i = 0; i < s.length; i++) {
    const c = s[i]
    if (quoted) {
      if (c !== '"') cell += c
      else if (s[i + 1] === '"') { cell += '"'; i++ }
      else quoted = false
    } else if (c === '"') quoted = true
    else if (c === ',') { rows.at(-1)!.push(cell); cell = '' }
    else if (c === '\n') { rows.at(-1)!.push(cell); cell = ''; rows.push([]) }
    else if (c !== '\r') cell += c
  }
  rows.at(-1)!.push(cell)
  const [head, ...body] = rows.filter((r) => r.some((x) => x !== ''))
  return body.map((r) => Object.fromEntries((head ?? []).map((h, i) => [h, (r[i] ?? '').replace(GUARDED, '')])))
}
