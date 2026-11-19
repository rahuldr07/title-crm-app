export interface NavCounts {
  overdue: number
  followUps: number
  brokenLinks: number
  exceptions?: number
  team?: number
}

export function navBadge(to: string, counts: NavCounts): number {
  if (to === '/dash') return counts.overdue
  if (to === '/clients') return counts.followUps
  if (to === '/team') return counts.team || counts.exceptions || 0
  if (to === '/counties') return counts.brokenLinks
  return 0
}
