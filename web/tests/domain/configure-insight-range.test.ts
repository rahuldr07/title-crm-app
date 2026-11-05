import { describe, expect, it } from 'vitest'
import { rangeOf, rangeParam } from '@/features/insight/reports/reportView'

describe('a report period typed or shared as a bare number', () => {
  it('reads range=7 and range=90 as the presets, which the address parser hands over as numbers', () => {
    expect(rangeOf(7)).toEqual({ preset: '7' })
    expect(rangeOf(90)).toEqual({ preset: '90' })
  })

  it('falls back to the last 30 days for a number that is no preset, or anything else', () => {
    expect(rangeOf(12)).toEqual({ preset: '30' })
    expect(rangeOf(true)).toEqual({ preset: '30' })
    expect(rangeOf({ from: 1 })).toEqual({ preset: '30' })
  })

  it('writes a day-count preset as a number, so the address reads range=7 and not range="7"', () => {
    expect(rangeParam({ preset: '7' })).toBe(7)
    expect(rangeParam({ preset: '90' })).toBe(90)
    expect(rangeParam({ preset: 'mtd' })).toBe('mtd')
    expect(rangeOf(rangeParam({ preset: '7' }))).toEqual({ preset: '7' })
  })
})
