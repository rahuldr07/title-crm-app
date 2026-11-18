import { describe, expect, it } from 'vitest'
import { withoutBar } from '@/app/drawer'

const groups = [
  { l: 'Production', t: [['My work', 'mywork', ''], ['How I’m doing', 'myperf', ''], ['Orders', 'orders', '']] },
  { l: 'HRMS', t: [['Leave', 'leave', '']] },
  { l: 'Reference', t: [['Link monitor', 'linkcheck', '']] },
] as const

describe('More on the phone', () => {
  it('lists only what the bottom bar does not already carry', () => {
    const more = withoutBar(groups.map((g) => ({ l: g.l, t: g.t.map((t) => [...t] as [string, string, string]) })), ['mywork', 'orders', 'leave', 'mypay'])
    expect(more.map((g) => [g.l, g.t.map((t) => t[1])])).toEqual([
      ['Production', ['myperf']],
      ['Reference', ['linkcheck']],
    ])
  })

  it('keeps every group when there is no bar', () => {
    const all = groups.map((g) => ({ l: g.l, t: g.t.map((t) => [...t] as [string, string, string]) }))
    expect(withoutBar(all, [])).toEqual(all)
  })
})

describe('sidebar badges', () => {
  it('keeps a broken-link count quiet for someone who cannot fix links', async () => {
    const { navBadge } = await import('@/app/badges')
    const counts = { overdue: 0, followUps: 0, brokenLinks: 5 }
    expect(navBadge('linkcheck', counts)).toEqual({ n: 5, warn: false })
    expect(navBadge('linkcheck', counts, false)).toEqual({ n: 5, warn: false, quiet: true })
    expect(navBadge('assign', { ...counts, exceptions: 3 })).toEqual({ n: 3, warn: true })
    expect(navBadge('assign', counts)).toBeNull()
    expect(navBadge('team', { ...counts, team: 2 })).toEqual({ n: 2, warn: true })
    expect(navBadge('team', counts)).toBeNull()
  })
})
