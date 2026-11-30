'use client'

import { useLayoutEffect, useRef, type InputHTMLAttributes } from 'react'

import { pesoKey, pesoPaste, pesoReformat, pesoText } from '@/lib/peso'

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type'> & {
  value: string
  onChange: (v: string) => void
}

/**
 * A peso box (v2 04 §10.2): commas while typing with the cursor kept, whole pesos, 15 digits,
 * centavos dropped on paste, Backspace and Delete across a comma. The value it hands back is the
 * shown text ("11,500,000"), which the shared rules already read with `digits()`.
 */
export function PesoInput({ value, onChange, onBlur, ...rest }: Props) {
  const ref = useRef<HTMLInputElement>(null)
  const caret = useRef<number | null>(null)
  useLayoutEffect(() => {
    const el = ref.current
    if (el && caret.current !== null && document.activeElement === el) el.setSelectionRange(caret.current, caret.current)
    caret.current = null
  })
  const put = (v: string, c: number) => {
    caret.current = c
    onChange(v)
  }
  return (
    <input
      {...rest}
      ref={ref}
      type="text"
      inputMode="numeric"
      autoComplete="off"
      value={value}
      onChange={(e) => {
        const r = pesoReformat(e.target.value, e.target.selectionStart ?? e.target.value.length)
        put(r.value, r.caret)
      }}
      onKeyDown={(e) => {
        const el = e.currentTarget
        if ((e.key === 'Backspace' || e.key === 'Delete') && el.selectionStart === el.selectionEnd) {
          const r = pesoKey(el.value, el.selectionStart ?? 0, e.key)
          if (r) {
            e.preventDefault()
            put(r.value, r.caret)
          }
        }
        rest.onKeyDown?.(e)
      }}
      onPaste={(e) => {
        const text = e.clipboardData.getData('text')
        if (!/[.,]/.test(text)) return
        e.preventDefault()
        const el = e.currentTarget
        const a = el.selectionStart ?? el.value.length
        const b = el.selectionEnd ?? a
        const pasted = pesoPaste(text)
        const r = pesoReformat(el.value.slice(0, a) + pasted + el.value.slice(b), a + pasted.length)
        put(r.value, r.caret)
      }}
      onBlur={(e) => {
        const t = pesoText(e.target.value)
        if (t !== value) onChange(t)
        onBlur?.(e)
      }}
    />
  )
}
