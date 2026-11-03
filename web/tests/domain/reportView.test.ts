import { describe, expect, it } from 'vitest'
import { chosenTab, reportSearch, seedTab } from '@/features/insight/reports/reportView'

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
