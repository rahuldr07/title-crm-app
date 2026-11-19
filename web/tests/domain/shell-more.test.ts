import { describe, expect, it } from 'vitest'
import { navBadge } from '@/app/badges'

describe('sidebar badges', () => {
  const counts = { overdue: 0, followUps: 0, brokenLinks: 5 }

  it('keeps a broken-link count quiet for someone who cannot fix links', () => {
    expect(navBadge('/counties', counts)).toEqual({ n: 5, warn: false })
    expect(navBadge('/counties', counts, false)).toEqual({ n: 5, warn: false, quiet: true })
  })

  it('puts each count on the item that holds its screen', () => {
    expect(navBadge('/team', { ...counts, exceptions: 3 })).toEqual({ n: 3, warn: true })
    expect(navBadge('/team', { ...counts, team: 2, exceptions: 3 })).toEqual({ n: 2, warn: true })
    expect(navBadge('/team', counts)).toBeNull()
    expect(navBadge('/clients', { ...counts, followUps: 4 })).toEqual({ n: 4, warn: true })
    expect(navBadge('/dash', { ...counts, overdue: 5 })).toEqual({ n: 5, warn: false })
    expect(navBadge('/approvals', counts)).toBeNull()
  })
})
