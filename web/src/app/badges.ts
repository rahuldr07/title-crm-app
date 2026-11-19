export interface NavCounts {
  overdue: number
  followUps: number
  brokenLinks: number
  exceptions?: number
  team?: number
  approvals?: number
}

export function navBadge(to: string, counts: NavCounts): number {
  if (to === '/dash') return counts.overdue
  if (to === '/clients') return counts.followUps
  if (to === '/team') return counts.team || counts.exceptions || 0
  if (to === '/approvals') return counts.approvals ?? 0
  if (to === '/counties') return counts.brokenLinks
  return 0
}

const SAYS: Record<string, (n: number) => string> = {
  '/dash': (n) => `${n} overdue`,
  '/clients': (n) => `${n} to follow up`,
  '/team': (n) => `${n} ${n === 1 ? 'needs' : 'need'} a look`,
  '/approvals': (n) => `${n} waiting`,
  '/counties': (n) => `${n} broken ${n === 1 ? 'link' : 'links'}`,
}

export const badgeSays = (to: string, n: number): string => SAYS[to]?.(n) ?? String(n)
