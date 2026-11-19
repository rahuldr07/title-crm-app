export interface NavCounts {
  overdue: number
  followUps: number
  brokenLinks: number
  exceptions?: number
  team?: number
}

export function navBadge(to: string, counts: NavCounts, mayFix = true): { n: number; warn: boolean; quiet?: true } | null {
  const team = counts.team || counts.exceptions
  if (to === '/dash' && counts.overdue) return { n: counts.overdue, warn: false }
  if (to === '/clients' && counts.followUps) return { n: counts.followUps, warn: true }
  if (to === '/team' && team) return { n: team, warn: true }
  if (to === '/counties' && counts.brokenLinks) return mayFix ? { n: counts.brokenLinks, warn: false } : { n: counts.brokenLinks, warn: false, quiet: true }
  return null
}
