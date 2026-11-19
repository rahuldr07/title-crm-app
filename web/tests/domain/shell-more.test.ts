import { describe, expect, it } from 'vitest'
import { navBadge } from '@/app/badges'

describe('sidebar badges', () => {
  const counts = { overdue: 0, followUps: 0, brokenLinks: 5 }

  it('shows the broken-link count on Counties', () => {
    expect(navBadge('/counties', counts)).toBe(5)
  })

  it('puts each count on the item that holds its screen', () => {
    expect(navBadge('/team', { ...counts, exceptions: 3 })).toBe(3)
    expect(navBadge('/team', { ...counts, team: 2, exceptions: 3 })).toBe(2)
    expect(navBadge('/team', counts)).toBe(0)
    expect(navBadge('/clients', { ...counts, followUps: 4 })).toBe(4)
    expect(navBadge('/dash', { ...counts, overdue: 5 })).toBe(5)
    expect(navBadge('/approvals', counts)).toBe(0)
  })
})
