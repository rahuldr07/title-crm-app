import { describe, expect, it } from 'vitest'
import type { Delivery } from '@/data/deliveries'
import { lateByDay } from '@/domain/orders/metrics'

const sent = (d: Date, late: boolean): Delivery => ({
  id: String(+d),
  d,
  cl: 'MGR',
  pr: 'Full search',
  slaH: 24,
  st: {},
  by: {},
  byName: {},
  hrs: 20,
  late,
})

describe('late orders by day', () => {
  const to = new Date(2026, 7, 3, 17, 30)

  it('gives one column per day, oldest first, ending today', () => {
    const days = lateByDay([], to, 7)
    expect(days).toHaveLength(7)
    expect(days[0]?.day).toEqual(new Date(2026, 6, 28))
    expect(days[6]?.day).toEqual(new Date(2026, 7, 3))
  })

  it('counts deliveries and how many were late on their day', () => {
    const days = lateByDay(
      [sent(new Date(2026, 7, 3, 9), false), sent(new Date(2026, 7, 3, 11), true), sent(new Date(2026, 7, 1, 8), true)],
      to,
      7,
    )
    expect(days[6]).toMatchObject({ total: 2, late: 1 })
    expect(days[4]).toMatchObject({ total: 1, late: 1 })
    expect(days[5]).toMatchObject({ total: 0, late: 0 })
  })

  it('leaves out deliveries before the window', () => {
    const days = lateByDay([sent(new Date(2026, 6, 1), true)], to, 7)
    expect(days.reduce((n, d) => n + d.total, 0)).toBe(0)
  })
})
