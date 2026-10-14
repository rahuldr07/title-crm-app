import { describe, expect, it } from 'vitest'
import { clearCode, digitAt, digitsOnly, editCode, isComplete } from '@/features/auth/sign-in/signInFlow'

describe('digitsOnly', () => {
  it('reads full-width digits and drops everything else', () => {
    expect(digitsOnly('１２３ ４５６７')).toBe('123456')
    expect(digitsOnly('a1-b2')).toBe('12')
  })
})

describe('editCode', () => {
  it('replaces only the edited box', () => {
    expect(editCode('123456', 2, '9').code).toBe('129456')
  })
  it('keeps the new digit when a typed character lands in a filled box', () => {
    expect(editCode('123456', 2, '39').code).toBe('129456')
    expect(editCode('123456', 2, '93').code).toBe('129456')
  })
  it('moves to the next box', () => {
    expect(editCode('', 0, '4').at).toBe(1)
    expect(editCode('12345', 5, '6').at).toBe(5)
  })
  it('lays a pasted code from the first box', () => {
    expect(editCode('12', 2, '987654', false).code).toBe('987654')
  })
  it('leaves a gap when a later box is filled first, and does not count it complete', () => {
    const edit = editCode('', 3, '7')
    expect(digitAt(edit.code, 3)).toBe('7')
    expect(digitAt(edit.code, 0)).toBe('')
    expect(isComplete(edit.code)).toBe(false)
  })
  it('ignores input with no digit', () => {
    expect(editCode('12', 2, 'x').code).toBe('12')
  })
})

describe('clearCode', () => {
  it('clears one box, not the ones after it', () => {
    expect(clearCode('123456', 2)).toEqual({ code: '12 456', at: 2 })
  })
  it('steps back to clear the previous box from an empty one', () => {
    expect(clearCode('12', 2)).toEqual({ code: '1', at: 1 })
  })
  it('stays on the first box', () => {
    expect(clearCode('', 0).at).toBe(0)
  })
})

describe('isComplete', () => {
  it('needs six digits', () => {
    expect(isComplete('123456')).toBe(true)
    expect(isComplete('12345')).toBe(false)
    expect(isComplete('12 456')).toBe(false)
  })
})
