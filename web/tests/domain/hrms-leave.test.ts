import { describe, expect, it } from 'vitest'
import { leaveCheck, leaveSpan } from '@/domain/leave/leave'
import { annualOf, earnsMonthly } from '@/domain/leave/balance'
import { currentLeaveTypes } from '@/domain/leave/leaveStore'

describe('the dates of a leave request', () => {
  it('names both ends of a leave longer than a day', () => {
    expect(leaveSpan({ from: new Date(2026, 7, 21), to: new Date(2026, 7, 24) })).toBe('08/21/2026 → 08/24/2026')
  })

  it('names one day once', () => {
    expect(leaveSpan({ from: new Date(2026, 7, 21, 9), to: new Date(2026, 7, 21, 18) })).toBe('08/21/2026')
  })
})

describe('the notice a leave request gives', () => {
  it('counts from the India date, which is already 08/04 at the seed’s 5:30 PM ET', () => {
    expect(leaveCheck('us', 'cl', 1, new Date(2026, 7, 5), new Date(2026, 7, 5)).notice).toBe(1)
    expect(leaveCheck('us', 'cl', 1, new Date(2026, 6, 27), new Date(2026, 6, 27)).notice).toBe(-8)
  })
})

describe('the kind that earns the leave days per month', () => {
  it('is the flagged kind, whose yearly days follow the policy and not its own figure', () => {
    const [casual] = currentLeaveTypes().filter(earnsMonthly)
    expect(casual?.k).toBe('cl')
    expect(annualOf({ ...casual!, annual: 15 }, 1)).toBe(12)
    expect(annualOf({ ...casual!, k: 'pl', monthly: false, annual: 15 }, 1)).toBe(15)
  })
})
