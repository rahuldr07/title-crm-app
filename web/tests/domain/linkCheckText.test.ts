import { describe, expect, it } from 'vitest'
import { checkHref, everyText, notifyText } from '@/domain/counties/linkCheckText'

describe('link check wording', () => {
  it('names who is told in words, not by key', () => {
    expect(notifyText('admins')).toBe('company admins')
    expect(notifyText('leads')).toBe('admins and department leads')
    expect(notifyText('everyone')).toBe('everyone')
  })

  it('says every day, never every 1 days', () => {
    expect(everyText(1)).toBe('day')
    expect(everyText(3)).toBe('3 days')
  })
})

describe('checking a link by hand before marking it working', () => {
  it('offers the address of a failing or never-checked link on the demo', () => {
    expect(checkHref({ u: 'alleghenycounty.us/recorder', s: 'broken' }, false)).toBe('https://alleghenycounty.us/recorder')
    expect(checkHref({ u: 'https://westhaven-ct.gov/tax', s: 'unchecked' }, false)).toBe('https://westhaven-ct.gov/tax')
  })

  it('offers nothing for a working link, a link with no address, or on the server, which checks for itself', () => {
    expect(checkHref({ u: 'https://example.gov', s: 'ok' }, false)).toBeNull()
    expect(checkHref({ u: '', s: 'none' }, false)).toBeNull()
    expect(checkHref({ u: 'https://example.gov', s: 'broken' }, true)).toBeNull()
  })
})
