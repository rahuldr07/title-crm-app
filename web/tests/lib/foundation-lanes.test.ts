import { describe, expect, it } from 'vitest'
import { laneAt } from '@/shared/lib/kanban'

describe('the lane a phone board is showing', () => {
  it('is the first lane before any scroll', () => expect(laneAt(0, 320, 6)).toBe(0))
  it('is the lane whose start is nearest the scroll position', () => {
    expect(laneAt(330, 320, 6)).toBe(1)
    expect(laneAt(470, 320, 6)).toBe(1)
    expect(laneAt(500, 320, 6)).toBe(2)
  })
  it('never passes the last lane', () => expect(laneAt(99999, 320, 6)).toBe(5))
  it('is the first lane when nothing is measured yet', () => {
    expect(laneAt(120, 0, 6)).toBe(0)
    expect(laneAt(120, 320, 0)).toBe(0)
  })
})
