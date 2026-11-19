import { describe, expect, it } from 'vitest'
import { applyDateFormat, fmtDate, fmtUsDate, iso, isDate, money, monthLabel, ordinal, parseDate, parseIso, spanText } from '@/shared/lib/format'

const AUG_3 = new Date(2026, 7, 3)

describe('a date on screen', () => {
  it('prints in the format the company picked, and a seed text date the same way', () => {
    expect(fmtDate(AUG_3)).toBe('08/03/2026')
    applyDateFormat('DD/MM/YYYY')
    expect(fmtDate(AUG_3)).toBe('03/08/2026')
    expect(fmtUsDate('08/03/2026')).toBe('03/08/2026')
    expect(fmtUsDate('soon')).toBe('soon')
  })

  it('reads a typed date in that format, and refuses a day the calendar does not have', () => {
    expect(parseDate('08/03/2026')).toEqual(AUG_3)
    applyDateFormat('DD/MM/YYYY')
    expect(parseDate('03/08/2026')).toEqual(AUG_3)
    expect(isDate(parseDate('31/02/2026'))).toBe(false)
    expect(isDate(parseDate('2026-08-03'))).toBe(false)
  })

  it('keys a day as YYYY-MM-DD, whatever the format, and reads it back', () => {
    applyDateFormat('DD/MM/YYYY')
    expect(iso(AUG_3)).toBe('2026-08-03')
    expect(parseIso('2026-08-03')).toEqual(AUG_3)
    expect(monthLabel(AUG_3)).toBe('Aug 2026')
  })
})

describe('figures in words', () => {
  it('prints dollars with cents and a true minus', () => {
    expect(money(1285.5)).toBe('$1,285.50')
    expect(money(-20)).toBe('−$20.00')
  })

  it('prints minutes under an hour and hours with padded minutes above', () => {
    expect([0, 25 * 60000 + 59000, 65 * 60000, -5000].map(spanText)).toEqual(['0m', '25m', '1h 05m', '0m'])
  })

  it('ends each day the way it is said', () => {
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22, 23, 31].map(ordinal)).toEqual(['1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '21st', '22nd', '23rd', '31st'])
  })
})
