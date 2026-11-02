import { describe, expect, it } from 'vitest'
import { blockedBy, disabledWithWhy } from '@/shared/lib/buttonProps'

describe('disabledWithWhy', () => {
  it('disables and points at the reason', () => {
    expect(disabledWithWhy(true, 'Needs the server', 'b1')).toEqual({ disabled: true, 'aria-describedby': 'b1-why' })
  })
  it('adds nothing while enabled', () => {
    expect(disabledWithWhy(false, 'x', 'b1')).toEqual({})
    expect(disabledWithWhy(undefined, undefined, 'b1')).toEqual({})
  })
  it('refuses a disabled control with no reason', () => {
    expect(() => disabledWithWhy(true, undefined, 'b1')).toThrow('A disabled control says why')
    expect(() => disabledWithWhy(true, '', 'b1')).toThrow('A disabled control says why')
  })
})

describe('blockedBy', () => {
  it('names the first reason that holds', () => {
    expect(blockedBy(null, false, 'Ask an admin', 'later')).toEqual({ disabled: true, why: 'Ask an admin' })
  })
  it('leaves the control enabled when no reason holds', () => {
    expect(blockedBy(undefined, null, false, '')).toEqual({})
  })
})
