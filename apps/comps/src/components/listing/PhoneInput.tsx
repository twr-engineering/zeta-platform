'use client'

import { useLayoutEffect, useRef, type InputHTMLAttributes } from 'react'

import { phoneTyped, type Country } from '@/lib/listings/contact'

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type'> & {
  country: Country
  value: string
  onChange: (country: Country, text: string) => void
}

/** The number beside the country code (v2 04 §10.3): spaced while typing, the cursor kept at its digit. */
export function PhoneInput({ country, value, onChange, ...rest }: Props) {
  const ref = useRef<HTMLInputElement>(null)
  const caret = useRef<number | null>(null)
  useLayoutEffect(() => {
    const el = ref.current
    if (el && caret.current !== null && document.activeElement === el) el.setSelectionRange(caret.current, caret.current)
    caret.current = null
  })
  return (
    <input
      {...rest}
      ref={ref}
      type="tel"
      inputMode="tel"
      autoComplete="off"
      value={value}
      onChange={(e) => {
        const r = phoneTyped(e.target.value, e.target.selectionStart ?? e.target.value.length, country)
        caret.current = r.caret
        onChange(r.country, r.text)
      }}
    />
  )
}
