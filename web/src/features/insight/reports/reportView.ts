export const SEED_TABS = ['Received', 'Assigned', 'Turnaround', 'By staff', 'By department', 'Quality', 'Money'] as const

export type SeedTab = (typeof SEED_TABS)[number]

export const seedTab = (param: string | undefined, priced: boolean): SeedTab =>
  SEED_TABS.find((t) => t === param && (t !== 'Money' || priced)) ?? 'Received'

export const chosenTab = <T extends string>(param: string | undefined, tabs: readonly T[]): T | undefined =>
  tabs.find((t) => t === param) ?? tabs[0]

export const reportSearch = (
  tab: string,
  first: string,
  pick: { sw?: string; dw?: string } = {},
): { tab?: string; sw?: string; dw?: string } => ({
  ...(tab === first ? {} : { tab }),
  ...(pick.sw ? { sw: pick.sw } : {}),
  ...(pick.dw ? { dw: pick.dw } : {}),
})
