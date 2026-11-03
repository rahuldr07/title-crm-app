import { describe, expect, it } from 'vitest'
import { overdueText } from '@/domain/orders/orderState'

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
