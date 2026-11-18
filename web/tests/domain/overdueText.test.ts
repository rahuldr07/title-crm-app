import { describe, expect, it } from 'vitest'
import { lateText, overdueText } from '@/domain/orders/orderState'

describe('overdueText', () => {
  it('keeps hours for orders', () => {
    expect(overdueText(786, false)).toBe('786h overdue')
  })
  it('shows days past 48 hours', () => {
    expect(overdueText(786, true)).toBe('33d overdue')
    expect(overdueText(48, true)).toBe('48h overdue')
    expect(overdueText(66, true)).toBe('3d overdue')
  })
})

describe('lateText', () => {
  it('reads hours and minutes', () => {
    expect(lateText(3 + 20 / 60, false)).toBe('3h 20m')
    expect(lateText(2, false)).toBe('2h')
    expect(lateText(0.5, false)).toBe('30m')
  })
  it('rounds to days past two', () => expect(lateText(66, true)).toBe('3d'))
})
