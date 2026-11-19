export const HIRING_TABS = ['Candidates', 'Openings', 'Joined and out'] as const

export type HiringTab = (typeof HIRING_TABS)[number]

const OLD_TABS: Record<string, HiringTab> = { Pipeline: 'Candidates', 'Open positions': 'Openings' }

export const hiringTab = (asked: string | undefined): HiringTab =>
  HIRING_TABS.find((t) => t === asked) ?? (asked && Object.hasOwn(OLD_TABS, asked) ? OLD_TABS[asked] : undefined) ?? 'Candidates'

export const hiringSearch = (tab: HiringTab, job: string): { tab?: string; job?: string } => ({
  ...(tab === 'Candidates' ? {} : { tab }),
  ...(job === 'all' ? {} : { job }),
})
