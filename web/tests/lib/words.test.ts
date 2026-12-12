import { describe, expect, it } from 'vitest'
import { bare, closest, words } from '@/shared/lib/words'

describe('words', () => {
  it('lower-cases, drops apostrophes and splits on anything else', () => {
    expect(words('O’Donnell, Margaret')).toEqual(['odonnell', 'margaret'])
    expect(words("o'donnell")).toEqual(['odonnell'])
    expect(words('Desai-Kapoor')).toEqual(['desai', 'kapoor'])
  })

  it('reads an identifier as its letters and digits only', () => {
    expect(bare('12-034-567-000')).toBe('12034567000')
    expect(bare('HW-25-1187')).toBe('hw251187')
  })

  it('finds the nearest stored word within a typo or two', () => {
    expect(closest('whitlok', ['Hale & Whitlock LLP'])).toBe('whitlock')
    expect(closest('vandarbilt', ['Vanderbilt Farms LLC'])).toBe('vanderbilt')
  })

  it('does not guess at a short word or one with a digit', () => {
    expect(closest('abc', ['Abbey Title'])).toBeNull()
    expect(closest('4821x', ['4821'])).toBeNull()
  })
})
