import { describe, expect, it } from 'vitest'
import { nextFollowUp, sameCompany } from '@/domain/leads/leads'
import { STALE_WARN } from '@/data/business'
import type { Lead } from '@/data/types'

describe('whether a typed company is one already on the books', () => {
  it('never matches under three characters', () => {
    expect(sameCompany('m', 'MGR')).toBe(false)
    expect(sameCompany('MG', 'MGR')).toBe(false)
    expect(sameCompany('NJ', 'NJ')).toBe(false)
  })

  it('never finds a short client code inside a longer name', () => {
    expect(sameCompany('Benjamin Title Co', 'NJ')).toBe(false)
    expect(sameCompany('Mgr Holdings', 'MGR')).toBe(false)
    expect(sameCompany('NTC Abstract Partners', 'NTC')).toBe(false)
  })

  it('matches a short code typed exactly', () => {
    expect(sameCompany('MGR', 'MGR')).toBe(true)
    expect(sameCompany(' mgr. ', 'MGR')).toBe(true)
  })

  it('ignores the words every title company shares', () => {
    expect(sameCompany('Title', 'Vanderbilt American Title')).toBe(false)
    expect(sameCompany('Abstract Co', 'Cascade Abstract Co')).toBe(false)
    expect(sameCompany('Title Services LLC', 'Ridgeline Title Services')).toBe(false)
  })

  it('matches whole words, not part of a word', () => {
    expect(sameCompany('Maver', 'Maverick Title of Texas')).toBe(false)
    expect(sameCompany('Maverick', 'Maverick Title of Texas')).toBe(true)
    expect(sameCompany('Morris', 'Morris James')).toBe(true)
  })

  it('matches the same name written another way', () => {
    expect(sameCompany('ridgeline title services, inc.', 'Ridgeline Title Services')).toBe(true)
    expect(sameCompany('Vanderbilt American', 'Vanderbilt American Title')).toBe(true)
    expect(sameCompany('Cascade Abstract Co', 'Cascade Abstract Company LLC')).toBe(true)
  })

  it('does not match two different companies that share one word', () => {
    expect(sameCompany('Cascade Land Partners', 'Cascade Abstract Co')).toBe(false)
    expect(sameCompany('American Title Group', 'Vanderbilt American Title')).toBe(false)
  })
})

describe('when a lead is next due a follow-up', () => {
  const daysAgo = (n: number) => {
    const d = new Date(2026, 7, 3, 12, 0)
    d.setDate(d.getDate() - n)
    return d
  }
  const lead = (over: Partial<Lead>): Lead => ({
    id: 'lx',
    co: 'Test Title Co',
    loc: 'Austin, TX',
    st: 'contacted',
    own: 'hw',
    contacts: [],
    notes: [{ w: 'hw', at: daysAgo(4), t: 'Spoke.' }],
    ...over,
  })

  it('counts down to the day it goes amber', () => {
    expect(nextFollowUp(lead({}))).toBe(`Follow up in ${STALE_WARN - 4}d`)
  })

  it('says now once it is flagged or quiet', () => {
    expect(nextFollowUp(lead({ flag: true }))).toBe('Follow up now')
    expect(nextFollowUp(lead({ notes: [{ w: 'hw', at: daysAgo(STALE_WARN), t: 'x' }] }))).toBe('Follow up now')
  })

  it('has none for a closed or parked lead', () => {
    expect(nextFollowUp(lead({ st: 'won', flag: true }))).toBeNull()
    expect(nextFollowUp(lead({ st: 'lost' }))).toBeNull()
    expect(nextFollowUp(lead({ st: 'notnow' }))).toBeNull()
  })
})

describe('a two-letter client code against a typed company', () => {
  it('does not match a company that only starts with the code', () => {
    expect(sameCompany('NJ Abstract', 'NJ')).toBe(false)
    expect(sameCompany('NJ Title Co', 'NJ')).toBe(false)
  })

  it('still matches a longer name that drops only the shared words', () => {
    expect(sameCompany('Morris James Title', 'Morris James')).toBe(true)
  })
})
