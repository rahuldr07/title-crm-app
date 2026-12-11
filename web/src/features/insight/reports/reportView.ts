import { DEFAULT_RANGE, RANGE_PRESETS, resolveRange, type RangeState } from '@/shared/lib/range'
import { fmtDate, parseIso } from '@/shared/lib/format'
import { dayParam } from '@/shared/lib/searchParams'

export const REPORT_TABS = ['Day', 'Work', 'Quality', 'Turnaround', 'Money'] as const

export type ReportTab = (typeof REPORT_TABS)[number]

export const TAB_INTRO: Record<ReportTab, string> = {
  Day: 'Daily order activity and progress.',
  Work: 'See how much work is completed and what is still pending.',
  Quality: 'Review QC scores, defects and staff performance.',
  Turnaround: 'Track delivery speed and identify delays.',
  Money: 'See billed, collected and outstanding amounts.',
}

export const DAY_VIEWS = ['Received', 'Assigned'] as const
export const WORK_VIEWS = ['By person', 'By department'] as const

const OLD = new Map<string, { tab: ReportTab; sub?: string }>([
  ['Received', { tab: 'Day' }],
  ['Assigned', { tab: 'Day', sub: 'Assigned' }],
  ['By staff', { tab: 'Work', sub: 'By person' }],
  ['By department', { tab: 'Work', sub: 'By department' }],
  ['Aging', { tab: 'Turnaround', sub: 'Open by age' }],
  ['SLA breaches', { tab: 'Turnaround', sub: 'Past the promise' }],
])

export function tabOf(param: string | undefined, sub: string | undefined, priced: boolean): { tab: ReportTab; sub?: string } {
  const hit = OLD.get(param ?? '') ?? { tab: REPORT_TABS.find((t) => t === param) ?? 'Day', ...(sub ? { sub: sub === 'Given out' ? 'Assigned' : sub } : {}) }
  return hit.tab === 'Money' && !priced ? { tab: 'Day' } : hit
}

export const chosenTab = <T extends string>(param: string | undefined, tabs: readonly T[]): T | undefined =>
  tabs.find((t) => t === param) ?? tabs[0]

export const reportSearch = (
  tab: string,
  first: string,
  pick: { sub?: string | undefined; sw?: string; dw?: string } = {},
): { tab?: string; sub?: string; sw?: string; dw?: string } => ({
  ...(tab === first ? {} : { tab }),
  ...(pick.sub ? { sub: pick.sub } : {}),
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

export function periodText(tab: ReportTab, day: string, range: RangeState): string {
  if (tab === 'Day') return day === 'all' ? 'Every day on file' : fmtDate(parseIso(day))
  if (tab === 'Work') return 'Work in hand right now'
  if (tab === 'Money') return 'Every month on file'
  const r = resolveRange(range)
  return `${fmtDate(r.from)} to ${fmtDate(r.to)}`
}
