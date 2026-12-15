import {
  evidenceOf,
  goalText,
  isClosed,
  keysOf,
  labelOf,
  measuresOf,
  measureText,
  standingOf,
  TARGET,
  weightOf,
  type Measure,
  type Mode,
  type Namer,
  type PerfRecord,
} from '@/domain/performance/perfModel'

const ACTIONS: Record<Measure, string> = {
  qc: 'Review the QC comments and add the recurring checks to your pre-submission checklist.',
  time: 'Review missed checkpoints and flag workload or handoff risks earlier.',
  errors: 'Review confirmed corrections and add a final check before the order moves on.',
}

const COACH: Record<Measure, string> = {
  qc: 'Review three recent QC comments with the lead. Turn recurring corrections into a checklist and ask for a spot check on the next five submissions.',
  time: 'Review the last three missed checkpoints. Start each day with the earliest deadlines and flag work at risk at least two hours before its checkpoint, where possible.',
  errors: 'Review confirmed corrections with the lead. Add a second check for the affected fields before the next five similar orders.',
}

export interface Line {
  label: string
  value: string
  evidence: string
  action?: string
}

export function feedbackOf(r: PerfRecord, nm: Namer): { going: Line[]; focus: Line[] } {
  const m = measuresOf(r)
  const going: Line[] = []
  const focus: Line[] = []
  for (const k of keysOf(r)) {
    const line = { label: labelOf(r.stage, k, nm), value: measureText(k, m[k]), evidence: evidenceOf(k, r) }
    const s = standingOf(k, m[k])
    if (s === 'good') going.push(line)
    else focus.push(s === 'focus' ? { ...line, action: ACTIONS[k] } : { ...line, value: '' })
  }
  return { going, focus }
}

export interface Step {
  label: string
  value: string
  evidence: string
  target: string
  action: string
  gap: number
}

export function stepsOf(r: PerfRecord, nm: Namer): Step[] {
  const m = measuresOf(r)
  return keysOf(r)
    .filter((k) => standingOf(k, m[k]) === 'focus')
    .map((k) => ({
      label: labelOf(r.stage, k, nm),
      value: measureText(k, m[k]),
      evidence: evidenceOf(k, r),
      target: goalText(k),
      action: COACH[k],
      gap: Math.abs((m[k] ?? 0) - TARGET[k]) * (k === 'qc' ? 20 : 1) * (weightOf(r, k) / 100),
    }))
    .sort((a, b) => b.gap - a.gap)
}

export function nextStepOf(r: PerfRecord, nm: Namer): { title: string; text: string } {
  const next = stepsOf(r, nm)[0]
  const m = measuresOf(r)
  const keys = keysOf(r)
  const seen = keys.filter((k) => m[k] !== null).length
  const text = !seen
    ? 'Collect QC reviews, delivery records or checkpoint data to review performance.'
    : next
      ? next.action
      : seen < keys.length
        ? 'Keep the current checks and record the remaining measures.'
        : 'Keep the current checks. All applicable measures are within target.'
  return { title: next ? `Next step · ${next.label}` : 'Next step', text }
}

export function missingOf(r: PerfRecord, nm: Namer): string[] {
  const m = measuresOf(r)
  return keysOf(r).filter((k) => m[k] === null).map((k) => labelOf(r.stage, k, nm))
}

const STRENGTH: Record<Measure, string> = { qc: 'QC quality', time: 'On-time delivery', errors: 'Search accuracy' }

export interface Best {
  label: string
  period: string
  value: string
  evidence: string
}

export function bestOf(r: PerfRecord, period: string | undefined): Best | null {
  if (!period) return null
  const m = measuresOf(r)
  const top = keysOf(r)
    .flatMap((k) => {
      const v = m[k]
      if (v === null) return []
      const margin = k === 'qc' ? (v - TARGET[k]) * 20 : k === 'errors' ? TARGET[k] - v : v - TARGET[k]
      return [{ k, v, margin }]
    })
    .sort((a, b) => b.margin - a.margin)[0]
  return top ? { label: STRENGTH[top.k], period, value: measureText(top.k, top.v), evidence: evidenceOf(top.k, r) } : null
}

export function bestPeriodOf(mode: Mode, period: string, months: readonly string[], years: readonly string[], today: string): string | undefined {
  if (mode === 'yearly') return years.find((y) => y <= period && isClosed(y, today))
  const max = period.slice(0, 7)
  return months.find((m) => isClosed(m, today) && (mode === 'daily' ? m < max : m <= max))
}

export interface Award {
  label: string
  gold: boolean
  period: string
  score: number
}

export function awardsOf(ranks: readonly { id: string; rank: number; score: number }[], period: string, mode: Mode, today: string): Map<string, Award> {
  const out = new Map<string, Award>()
  if (mode === 'daily' || !isClosed(period, today)) return out
  for (const [i, r] of ranks.entries()) {
    if (i === 0) out.set(r.id, { label: mode === 'monthly' ? 'Employee of the Month' : 'Employee of the Year', gold: true, period, score: r.score })
    else if (mode === 'monthly' && r.rank <= 3) out.set(r.id, { label: 'Monthly Top 3', gold: false, period, score: r.score })
  }
  return out
}

export interface Report {
  key: string
  mode: Mode
  period: string
}

export function reportsOf(id: string, days: readonly string[], months: readonly string[], years: readonly string[], today: string): Report[] {
  const closedYears = years.filter((y) => isClosed(y, today)).slice(0, 2)
  const closedMonths = months.filter((m) => isClosed(m, today)).slice(0, 3)
  const daily = days.filter((d) => d < today).slice(-5).reverse()
  return [
    ...closedYears.map((period) => ({ mode: 'yearly' as const, period })),
    ...closedMonths.map((period) => ({ mode: 'monthly' as const, period })),
    ...daily.map((period) => ({ mode: 'daily' as const, period })),
  ].map((x) => ({ ...x, key: `${id}:${x.mode}:${x.period}` }))
}
