import { describe, expect, it } from 'vitest'
import { everyText, notifyText } from '@/domain/counties/linkCheckText'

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
