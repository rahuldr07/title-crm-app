import { describe, expect, it } from 'vitest'
import { filterSummary } from '@/shared/lib/filterSummary'

describe('filterSummary', () => {
  it('says what is on screen', () => {
    expect(filterSummary(5, 17, 'open orders', ['in Search', 'for MGR'])).toBe('Showing 5 of 17 open orders in Search, for MGR.')
  })
  it('says the plain total with no filter', () => {
    expect(filterSummary(17, 17, 'open orders', [])).toBe('Showing 17 of 17 open orders.')
  })
  it('uses the singular for a total of one', () => {
    expect(filterSummary(1, 1, 'stages', [])).toBe('Showing 1 of 1 stage.')
    expect(filterSummary(1, 1, 'open orders', ['in Search'])).toBe('Showing 1 of 1 open order in Search.')
    expect(filterSummary(1, 1, 'people', [])).toBe('Showing 1 of 1 person.')
    expect(filterSummary(1, 1, 'counties', [])).toBe('Showing 1 of 1 county.')
    expect(filterSummary(1, 1, 'counts', [])).toBe('Showing 1 of 1 count.')
    expect(filterSummary(1, 1, 'things', [])).toBe('Showing 1 of 1 things.')
    expect(filterSummary(1, 4, 'stages', [])).toBe('Showing 1 of 4 stages.')
  })
  it('says when nothing matches and what to do', () => {
    expect(filterSummary(0, 17, 'open orders', ['in Search', 'for MGR'])).toBe(
      'No open orders in Search, for MGR. Take a filter off to see more.',
    )
  })
})
