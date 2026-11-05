import { describe, expect, it } from 'vitest'
import { sameCompany } from '@/domain/leads/leads'

describe('a two-letter client code against a typed company', () => {
  it('does not match a company that only starts with the code', () => {
    expect(sameCompany('NJ Abstract', 'NJ')).toBe(false)
    expect(sameCompany('NJ Title Co', 'NJ')).toBe(false)
  })

  it('still matches a longer name that drops only the shared words', () => {
    expect(sameCompany('Morris James Title', 'Morris James')).toBe(true)
  })
})
