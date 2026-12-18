import { describe, expect, it } from 'vitest'

import { addMonths, clampDay, dayName, isISODate, monthGrid } from '@/lib/calendar'
import { pesoDigits, pesoKey, pesoPaste, pesoReformat, pesoText } from '@/lib/peso'

// v2 04 §10.2 (T-F-PESO-*).
describe('peso boxes', () => {
  it('commas go in while typing; letters and leading zeros go; 15 digits at most', () => {
    expect(pesoText('11500000')).toBe('11,500,000')
    expect(pesoText('00a12b3')).toBe('123')
    expect(pesoText('0')).toBe('')
    expect(pesoDigits('1234567890123456789')).toBe('123456789012345')
  })
  it('keeps the cursor next to the same digit, also in the middle', () => {
    expect(pesoReformat('12,500,000', 2)).toEqual({ value: '12,500,000', caret: 2 })
    expect(pesoReformat('1,5000,000', 6)).toEqual({ value: '15,000,000', caret: 6 })
    expect(pesoReformat('1150000', 7)).toEqual({ value: '1,150,000', caret: 9 })
    // A typed dot starts the centavos, which are dropped (issue #93).
    let typed = { value: '', caret: 0 }
    for (const ch of '3400000.75') typed = pesoReformat(typed.value.slice(0, typed.caret) + ch + typed.value.slice(typed.caret), typed.caret + 1)
    expect(typed).toEqual({ value: '3,400,000.', caret: 10 })
    expect(pesoText(typed.value)).toBe('3,400,000')
    expect(pesoReformat('3,400,000', 9)).toEqual({ value: '3,400,000', caret: 9 })
    expect(pesoReformat('.', 1)).toEqual({ value: '', caret: 0 })
    expect(pesoReformat('01,000', 1)).toEqual({ value: '1,000', caret: 0 })
  })
  it('a pasted amount drops its centavos', () => {
    expect(pesoPaste('11,500,000.75')).toBe('11500000')
    expect(pesoPaste('11,500,000.00')).toBe('11500000')
    expect(pesoPaste('₱ 8,000,000')).toBe('8000000')
  })
  it('Backspace after a comma and Delete before one remove the digit beside it', () => {
    expect(pesoKey('1,500,000', 2, 'Backspace')).toEqual({ value: '500,000', caret: 0 })
    expect(pesoKey('11,500,000', 3, 'Backspace')).toEqual({ value: '1,500,000', caret: 1 })
    expect(pesoKey('11,500,000', 2, 'Delete')).toEqual({ value: '1,100,000', caret: 3 })
    expect(pesoKey('11,500,000', 1, 'Backspace')).toBeNull()
  })
})

describe('calendar dates (v2 05 §6.3)', () => {
  it('a month grid starts on the Sunday on or before the 1st', () => {
    const g = monthGrid(2026, 10) // November 2026: the 1st is a Sunday
    expect(g[0]).toBe('2026-11-01')
    expect(g).toHaveLength(42)
    expect(monthGrid(2026, 11)[0]).toBe('2026-11-29')
  })
  it('months keep the day where it fits; ranges clamp', () => {
    expect(addMonths('2026-01-31', 1)).toBe('2026-02-28')
    expect(addMonths('2024-01-31', 1)).toBe('2024-02-29')
    expect(addMonths('2026-03-15', -12)).toBe('2025-03-15')
    expect(clampDay('1999-12-31', '2000-01-01', '2026-12-01')).toBe('2000-01-01')
  })
  it('names and validity', () => {
    expect(dayName('2026-11-26')).toBe('Thursday, 26 November 2026')
    expect(isISODate('2026-02-30')).toBe(false)
    expect(isISODate('2026-02-28')).toBe(true)
  })
})
