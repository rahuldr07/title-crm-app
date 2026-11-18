import { describe, expect, it } from 'vitest'
import { dueMeta, lateText, overdueText } from '@/domain/orders/orderState'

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
  it('never reads zero minutes', () => expect(lateText(10 / 3600, false)).toBe('1m'))
})

describe('dueMeta late', () => {
  const ref = new Date(2026, 7, 3, 17, 30)
  const hours = (n: number) => new Date(ref.getTime() + n * 3600000)
  it('is set only for an undelivered order past its due time', () => {
    expect(dueMeta(hours(-3), undefined, undefined, ref).late).toBe('3h')
    expect(dueMeta(hours(2), undefined, undefined, ref).late).toBeUndefined()
  })
  it('is not set once the order was delivered, paused or cancelled', () => {
    expect(dueMeta(hours(-3), hours(-1), undefined, ref).late).toBeUndefined()
    expect(dueMeta(hours(-3), hours(-4), undefined, ref).late).toBeUndefined()
    expect(dueMeta(hours(-3), undefined, 'paused', ref).late).toBeUndefined()
    expect(dueMeta(hours(-3), undefined, 'canceled', ref).late).toBeUndefined()
  })
})
