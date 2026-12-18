/**
 * Peso boxes (v2 04 §10.2): commas go in while typing and the cursor stays next to the same
 * digit; whole pesos only; letters and other characters are dropped; leading zeros go; at most 15
 * digits. A pasted amount with centavos keeps its pesos. Backspace just after a comma, or Delete
 * just before one, removes the digit next to it. Pure, so the box and its tests share it.
 */
export const PESO_MAX_DIGITS = 15

export type PesoEdit = { value: string; caret: number }

const group = (d: string) => d.replace(/\B(?=(\d{3})+(?!\d))/g, ',')

/** Digits only, no leading zeros, at most 15. */
export function pesoDigits(s: string): string {
  return s.replace(/\D/g, '').replace(/^0+(?=\d)/, '').replace(/^0$/, '').slice(0, PESO_MAX_DIGITS)
}

/** The shown text for a stored or typed amount: "11500000" → "11,500,000"; centavos are dropped. */
export const pesoText = (s: string) => group(pesoDigits(s.split('.')[0]))

/**
 * Reformat after the browser changed the box: `raw` is its new text, `caret` the cursor in it.
 * The cursor lands after the same count of digits it followed in `raw`. A typed dot starts the
 * centavos: it stays in view, and every digit after it is dropped (leaving the box removes it).
 */
export function pesoReformat(raw: string, caret: number): PesoEdit {
  const dot = raw.indexOf('.')
  if (dot >= 0) {
    const whole = pesoReformat(raw.slice(0, dot), Math.min(caret, dot))
    if (!whole.value) return whole
    const value = `${whole.value}.`
    return { value, caret: caret > dot ? value.length : whole.caret }
  }
  const before = raw.slice(0, caret).replace(/\D/g, '').length
  const all = raw.replace(/\D/g, '')
  const lead = all.length - all.replace(/^0+(?=\d)/, '').replace(/^0$/, '').length
  const digits = pesoDigits(raw)
  const keep = Math.max(0, Math.min(digits.length, before - lead))
  const value = group(digits)
  return { value, caret: caretAfter(value, keep) }
}

/** The position just after the n-th digit of a grouped value (0: the start). */
function caretAfter(value: string, n: number): number {
  if (n <= 0) return 0
  let seen = 0
  for (let i = 0; i < value.length; i++) if (/\d/.test(value[i]) && ++seen === n) return i + 1
  return value.length
}

/** A pasted amount: centavos dropped ("11,500,000.75" → "11500000"), then digits only. */
export function pesoPaste(text: string): string {
  const t = text.trim().replace(/,/g, '')
  const m = /^[^\d]*(\d+)(?:\.\d*)?[^\d]*$/.exec(t)
  return pesoDigits(m ? m[1] : t)
}

/**
 * Backspace just after a comma or Delete just before one (no selection): remove the digit on
 * the far side of the comma. Null when the key is not that case (the browser handles it).
 */
export function pesoKey(value: string, caret: number, key: 'Backspace' | 'Delete'): PesoEdit | null {
  if (key === 'Backspace' && value[caret - 1] === ',' && caret >= 2) {
    const raw = value.slice(0, caret - 2) + value.slice(caret - 1)
    return pesoReformat(raw, caret - 2)
  }
  if (key === 'Delete' && value[caret] === ',' && caret + 1 < value.length) {
    const raw = value.slice(0, caret + 1) + value.slice(caret + 2)
    return pesoReformat(raw, caret)
  }
  return null
}
