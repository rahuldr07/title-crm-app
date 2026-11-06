import { describe, expect, it } from 'vitest'
import { chosenTab, dayOf, rangeOf, rangeParam, reportSearch, seedTab } from '@/features/insight/reports/reportView'

describe('the report tab in the address', () => {
  it('opens the tab named in the address', () => {
    expect(seedTab('Turnaround', false)).toBe('Turnaround')
    expect(seedTab('By staff', false)).toBe('By staff')
  })

  it('falls back to Received for an unknown tab, and for Money without pricing', () => {
    expect(seedTab('Nonsense', true)).toBe('Received')
    expect(seedTab('Money', false)).toBe('Received')
    expect(seedTab('Money', true)).toBe('Money')
  })

  it('writes the first tab as no parameter, and keeps a chosen person or department', () => {
    expect(reportSearch('Received', 'Received')).toEqual({})
    expect(reportSearch('Quality', 'Received')).toEqual({ tab: 'Quality' })
    expect(reportSearch('By staff', 'Received', { sw: 'pd' })).toEqual({ tab: 'By staff', sw: 'pd' })
    expect(reportSearch('By department', 'Received', { dw: 'search' })).toEqual({ tab: 'By department', dw: 'search' })
  })

  it('picks a server tab by its title, else the first one', () => {
    expect(chosenTab('Aging', ['Received', 'Aging'])).toBe('Aging')
    expect(chosenTab('Money', ['Received', 'Aging'])).toBe('Received')
  })
})

describe('the report period in the address', () => {
  it('reads a preset or a custom span, and falls back to the last 30 days', () => {
    expect(rangeOf('7')).toEqual({ preset: '7' })
    expect(rangeOf('2026-10-01..2026-10-15')).toEqual({ preset: 'custom', from: '2026-10-01', to: '2026-10-15' })
    expect(rangeOf('nonsense')).toEqual({ preset: '30' })
    expect(rangeOf(undefined)).toEqual({ preset: '30' })
  })

  it('writes the default as no parameter and round-trips the rest', () => {
    expect(rangeParam({ preset: '30' })).toBeUndefined()
    expect(rangeParam({ preset: 'mtd' })).toBe('mtd')
    expect(rangeOf(rangeParam({ preset: 'custom', from: '2026-10-01', to: '2026-10-15' }))).toEqual({ preset: 'custom', from: '2026-10-01', to: '2026-10-15' })
  })
})

describe('the report day in the address', () => {
  it('keeps every received day as all, a real day as itself, and drops anything else', () => {
    expect(dayOf('all')).toBe('all')
    expect(dayOf('2026-08-01')).toBe('2026-08-01')
    expect(dayOf('2026-02-30')).toBeNull()
    expect(dayOf('everything')).toBeNull()
    expect(dayOf(undefined)).toBeNull()
  })
})
