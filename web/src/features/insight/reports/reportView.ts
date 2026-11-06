import { DEFAULT_RANGE, RANGE_PRESETS, type RangeState } from '@/shared/lib/range'
import { dayParam } from '@/shared/lib/searchParams'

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

export const dayOf = (raw: unknown): string | null => (raw === 'all' ? raw : dayParam(raw))

export const rangeOf = (raw: unknown): RangeState => {
  const param = typeof raw === 'number' ? String(raw) : typeof raw === 'string' ? raw : undefined
  const [from, to] = (param?.split('..') ?? []).map(dayParam)
  if (from && to) return from <= to ? { preset: 'custom', from, to } : DEFAULT_RANGE
  return param && RANGE_PRESETS.some(([k]) => k === param) ? { preset: param } : DEFAULT_RANGE
}

export const rangeParam = (r: RangeState): string | number | undefined =>
  r.preset === 'custom' && r.from && r.to
    ? `${r.from}..${r.to}`
    : r.preset === DEFAULT_RANGE.preset
      ? undefined
      : /^\d+$/.test(r.preset)
        ? Number(r.preset)
        : r.preset
