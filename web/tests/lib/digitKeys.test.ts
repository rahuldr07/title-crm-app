import { describe, expect, it } from 'vitest'
import { digitKey } from '@/shared/lib/digitKeys'

const SCORES = ['1', '2', '3', '4', '5']

describe('digit keys on a score input', () => {
  it('picks the option a digit names', () => expect(digitKey('3', SCORES)).toBe('3'))
  it('ignores a key that is not a digit', () => {
    expect(digitKey('a', SCORES)).toBeNull()
    expect(digitKey('ArrowRight', SCORES)).toBeNull()
    expect(digitKey(' ', SCORES)).toBeNull()
  })
  it('ignores a digit no option carries', () => {
    expect(digitKey('6', SCORES)).toBeNull()
    expect(digitKey('0', SCORES)).toBeNull()
  })
  it('leaves options that are words alone', () => expect(digitKey('1', ['light', 'dark'])).toBeNull())
})
