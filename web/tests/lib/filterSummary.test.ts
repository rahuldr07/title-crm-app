import { describe, expect, it } from 'vitest'
import { filterSummary } from '@/shared/lib/filterSummary'

describe('filterSummary', () => {
  it('says what is on screen', () => {
    expect(filterSummary(5, 17, 'open orders', ['in Search', 'for MGR'])).toBe('Showing 5 of 17 open orders in Search, for MGR.')
  })
  it('says the plain total with no filter', () => {
    expect(filterSummary(17, 17, 'open orders', [])).toBe('Showing 17 of 17 open orders.')
  })
  it('says when nothing matches and what to do', () => {
    expect(filterSummary(0, 17, 'open orders', ['in Search', 'for MGR'])).toBe(
      'No open orders in Search, for MGR. Take a filter off to see more.',
    )
  })
})
