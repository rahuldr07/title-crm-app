import { describe, expect, it } from 'vitest'
import { dayParam, monthParam } from '@/shared/lib/searchParams'
import { rangeOf } from '@/features/insight/reports/reportView'

describe('a day in the address', () => {
  it('takes a real calendar day written YYYY-MM-DD', () => {
    expect(dayParam('2026-08-03')).toBe('2026-08-03')
    expect(dayParam('2024-02-29')).toBe('2024-02-29')
  })

  it('drops anything else', () => {
    for (const v of ['2026-02-30', '2026-13-01', '2026-8-3', 'today', '', 20260803, undefined]) expect(dayParam(v)).toBeNull()
  })
})

describe('a month in the address', () => {
  it('takes a month written as the screens write it', () => expect(monthParam('Jul 2026')).toBe('Jul 2026'))

  it('drops a month that is not one, or not among those known', () => {
    for (const v of ['Foo 2026', 'Jul', '2026-07', 'jul 2026', 7]) expect(monthParam(v)).toBeNull()
    expect(monthParam('Jan 2020', ['Jul 2026'])).toBeNull()
    expect(monthParam('Jul 2026', ['Jul 2026'])).toBe('Jul 2026')
  })
})

describe('a report span in the address', () => {
  it('drops a span with an impossible day or its ends the wrong way round', () => {
    expect(rangeOf('2026-02-30..2026-03-10')).toEqual({ preset: '30' })
    expect(rangeOf('2026-10-15..2026-10-01')).toEqual({ preset: '30' })
    expect(rangeOf('abc..def')).toEqual({ preset: '30' })
    expect(rangeOf('2026-10-01..2026-10-01')).toEqual({ preset: 'custom', from: '2026-10-01', to: '2026-10-01' })
  })
})
