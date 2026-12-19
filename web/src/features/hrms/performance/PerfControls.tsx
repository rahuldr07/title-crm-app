import type { ReactNode } from 'react'
import { iso, parseIso } from '@/shared/lib/format'
import { inBar } from '@/shared/ui/style'
import { Select } from '@/shared/ui/Controls'
import { DatePicker } from '@/shared/ui/DatePicker'
import { Seg } from '@/shared/ui/Seg'
import { isClosed, periodText, RULES, type Mode } from '@/domain/performance/perfModel'
import type { Perf } from './usePerf'

export interface View {
  mode: Mode
  day: string
  month: string
  year: string
  dept: string
}

export const periodOf = (v: View): string => (v.mode === 'daily' ? v.day : v.mode === 'yearly' ? v.year : v.month)

export const firstView = (p: Perf): View => ({
  mode: 'monthly',
  day: p.days.at(-1) ?? p.today,
  month: p.months.find((m) => isClosed(m, p.today)) ?? p.today.slice(0, 7),
  year: p.years[0] ?? p.today.slice(0, 4),
  dept: '',
})

const MODES = [['daily', 'Daily'], ['monthly', 'Monthly'], ['yearly', 'Yearly']] as const

function stateOf(v: View, today: string): string {
  if (v.mode === 'daily') return v.day === today ? 'Workday in progress' : 'Daily report'
  const unit = RULES[v.mode].unit
  return isClosed(periodOf(v), today) ? `Closed ${unit}` : `${unit[0]?.toUpperCase() ?? ''}${unit.slice(1)} to date`
}

export function PerfControls({ view, set, perf, extra }: { view: View; set: (v: View) => void; perf: Perf; extra?: ReactNode }) {
  const first = perf.days[0]
  return (
    <div className="mb-3 flex flex-wrap items-center gap-3">
      <Seg label="Reporting period" options={MODES} value={view.mode} onChange={(mode) => set({ ...view, mode })} />
      {view.mode === 'daily' ? (
        <DatePicker
          label="Date"
          zone="IST"
          value={parseIso(view.day)}
          {...(first ? { min: parseIso(first) } : {})}
          max={parseIso(perf.today)}
          onChange={(d) => d && set({ ...view, day: iso(d) })}
        />
      ) : view.mode === 'monthly' ? (
        <Select label="Month" className={inBar} options={perf.months.map((m) => [m, periodText(m)] as const)} value={view.month} onChange={(month) => set({ ...view, month })} />
      ) : (
        <Select label="Year" className={inBar} options={perf.years.map((y) => [y, y] as const)} value={view.year} onChange={(year) => set({ ...view, year })} />
      )}
      <span className="text-13 text-ink2">{stateOf(view, perf.today)}</span>
      <Select
        label="Department"
        className={inBar}
        options={[['', 'All departments'] as const, ...[...new Set(perf.members.map((m) => m.stage))].map((s) => [s, perf.nm(s)] as const)]}
        value={view.dept}
        onChange={(dept) => set({ ...view, dept })}
      />
      {extra}
    </div>
  )
}
