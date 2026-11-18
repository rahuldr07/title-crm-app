export interface NavCounts {
  overdue: number
  followUps: number
  brokenLinks: number
  exceptions?: number
  team?: number
}

export function navBadge(route: string, counts: NavCounts, mayFix = true): { n: number; warn: boolean; quiet?: true } | null {
  if (route === 'dash' && counts.overdue) return { n: counts.overdue, warn: false }
  if (route === 'leads' && counts.followUps) return { n: counts.followUps, warn: true }
  if (route === 'team' && counts.team) return { n: counts.team, warn: true }
  if (route === 'assign' && counts.exceptions) return { n: counts.exceptions, warn: true }
  if (route === 'linkcheck' && counts.brokenLinks) return mayFix ? { n: counts.brokenLinks, warn: false } : { n: counts.brokenLinks, warn: false, quiet: true }
  return null
}
