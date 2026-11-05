import { describe, expect, it } from 'vitest'
import { leaveSpan } from '@/domain/leave/leave'

describe('the dates of a leave request', () => {
  it('names both ends of a leave longer than a day', () => {
    expect(leaveSpan({ from: new Date(2026, 7, 21), to: new Date(2026, 7, 24) })).toBe('08/21/2026 → 08/24/2026')
  })

  it('names one day once', () => {
    expect(leaveSpan({ from: new Date(2026, 7, 21, 9), to: new Date(2026, 7, 21, 18) })).toBe('08/21/2026')
  })
})
