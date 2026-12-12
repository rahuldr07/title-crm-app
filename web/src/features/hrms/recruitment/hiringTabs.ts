export const HIRING_TABS = ['Candidates', 'Openings', 'Joined and exited'] as const

export type HiringTab = (typeof HIRING_TABS)[number]

export const MAIN_TAB_NAME: Partial<Record<HiringTab, string>> = { 'Joined and exited': 'Joined and out' }

const OLD_TABS: Record<string, HiringTab> = { Pipeline: 'Candidates', 'Open positions': 'Openings', 'Joined and out': 'Joined and exited' }

export const hiringTab = (asked: string | undefined): HiringTab =>
  HIRING_TABS.find((t) => t === asked) ?? (asked && Object.hasOwn(OLD_TABS, asked) ? OLD_TABS[asked] : undefined) ?? 'Candidates'

export const hiringSearch = (tab: HiringTab, job: string): { tab?: string; job?: string } => ({
  ...(tab === 'Candidates' ? {} : { tab }),
  ...(job === 'all' ? {} : { job }),
})
