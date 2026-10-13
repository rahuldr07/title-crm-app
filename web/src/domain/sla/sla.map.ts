import { ASSIGN_STAGES } from '@/data/org'
import type { Budget } from '@/domain/company/companyStore'
import type { WireProduct } from '@/domain/clients/clients.api'
import type { WireHoliday, WireSettings, WireShares, WireSplit } from './sla.api'

const KEYS = ['search', 'search_qc', 'typing', 'typing_qc', 'rts'] as const

export const sharesToPct = (s: WireShares): Record<string, number> =>
  Object.fromEntries(ASSIGN_STAGES.map((stage, i) => [stage, (s[KEYS[i] ?? 'search'] ?? 0) / 100]))

export const pctToShares = (pct: Record<string, number>): WireShares => {
  const bps = (i: number) => Math.round((pct[ASSIGN_STAGES[i] ?? ''] ?? 0) * 100)
  return { search: bps(0), search_qc: bps(1), typing: bps(2), typing_qc: bps(3), rts: bps(4) }
}

const productSplits = (splits: readonly WireSplit[], products: readonly WireProduct[]) =>
  splits.flatMap((s) => {
    const code = products.find((p) => p.id === s.product_id)?.code
    return s.tier === null && code ? [{ id: s.id, code, shares: s.shares }] : []
  })

export const budgetFrom = (settings: WireSettings, splits: readonly WireSplit[], products: readonly WireProduct[]): Budget => ({
  buffer: settings.buffer_bps / 100,
  base: sharesToPct(settings.shares),
  over: productSplits(splits, products).map((s) => ({ pr: s.code, shares: sharesToPct(s.shares) })),
})

export const splitIdsFrom = (splits: readonly WireSplit[], products: readonly WireProduct[]): Record<string, string> =>
  Object.fromEntries(productSplits(splits, products).map((s) => [s.code, s.id]))

export const tierSplitCount = (splits: readonly WireSplit[]): number => splits.filter((s) => s.tier !== null).length

export const runFrom = (mode: WireSettings['clock_mode']): '247' | 'biz' => (mode === 'always' ? '247' : 'biz')

export const modeFrom = (run: string): WireSettings['clock_mode'] => (run === 'biz' ? 'business_hours' : 'always')

export const toBps = (percent: number): number => Math.round(percent * 100)

export interface HolidayRow {
  id: string
  day: string
  name: string
}

export const holidaysFrom = (all: readonly WireHoliday[], calendar: WireHoliday['calendar']): HolidayRow[] =>
  all
    .filter((h) => h.calendar === calendar)
    .map(({ id, day, name }) => ({ id, day, name }))
    .sort((a, b) => a.day.localeCompare(b.day))

export const WEEKDAYS: readonly (readonly [number, string])[] = [
  [1, 'Mon'],
  [2, 'Tue'],
  [3, 'Wed'],
  [4, 'Thu'],
  [5, 'Fri'],
  [6, 'Sat'],
  [7, 'Sun'],
]

export const toggleWeekday = (days: readonly number[], day: number, on: boolean): number[] =>
  WEEKDAYS.map(([d]) => d).filter((d) => (d === day ? on : days.includes(d)))

export const dayLabel = (iso: string): string => {
  const [y, m, d] = iso.split('-').map(Number)
  return y && m && d ? `${String(m).padStart(2, '0')}/${String(d).padStart(2, '0')}/${y}` : iso
}
