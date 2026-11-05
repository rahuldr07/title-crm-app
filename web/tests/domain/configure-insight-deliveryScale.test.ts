import { describe, expect, it } from 'vitest'
import { dayTip, xTicks, yTicks } from '@/shared/ui/deliveryScale'

describe('the delivered-by-day scale', () => {
  it('steps the y axis in 1, 2 or 5 times a power of ten, at most four steps, topping at or above the peak', () => {
    expect(yTicks(3)).toEqual([0, 1, 2, 3])
    expect(yTicks(14)).toEqual([0, 5, 10, 15])
    expect(yTicks(9)).toEqual([0, 5, 10])
    expect(yTicks(40)).toEqual([0, 10, 20, 30, 40])
    expect(yTicks(0)).toEqual([0, 1])
  })

  it('labels the last day always, and counts back evenly from it', () => {
    expect(xTicks(7)).toEqual([0, 2, 4, 6])
    expect(xTicks(30)).toEqual([1, 5, 9, 13, 17, 21, 25, 29])
  })

  it('says the day, what was delivered and how many were late', () => {
    expect(dayTip({ day: new Date(2026, 6, 22), total: 14, late: 2 })).toBe('07/22: 14 delivered, 2 late')
    expect(dayTip({ day: new Date(2026, 6, 22), total: 5, late: 0 })).toBe('07/22: 5 delivered, all on time')
    expect(dayTip({ day: new Date(2026, 6, 22), total: 0, late: 0 })).toBe('07/22: nothing delivered')
  })
})
