import type { Delivery } from '@/data/deliveries'
import { ASSIGN_STAGES } from '@/data/org'
import type { QcEntry } from '@/data/quality'
import { checkpoints } from '@/domain/assignment/sla'
import { iso } from '@/shared/lib/format'

export type Measure = 'qc' | 'time' | 'errors'
export type Mode = 'daily' | 'monthly' | 'yearly'
export type Namer = (key: string) => string

export interface PerfRecord {
  stage: string
  assigned: number
  completed: number
  onTime: number
  timeEligible: number
  excused: number
  days: number
  qcReviewed: number
  qcPoints: number
  delivered: number
  errors: number
}

export type Book = Map<string, Map<string, PerfRecord>>

export const WEIGHTS: Record<string, Partial<Record<Measure, number>>> = {
  Search: { qc: 40, time: 35, errors: 25 },
  'Search QC': { time: 100 },
  Typing: { qc: 50, time: 50 },
  'Typing QC': { time: 100 },
  RTS: { time: 100 },
}

export const TARGET: Record<Measure, number> = { qc: 4.5, time: 95, errors: 2 }

export const RULES = {
  monthly: { label: 'Monthly', unit: 'month', length: 7, days: 5, assigned: 30 },
  yearly: { label: 'Yearly', unit: 'year', length: 4, days: 60, assigned: 360 },
} as const

const blank = (stage: string): PerfRecord => ({
  stage, assigned: 0, completed: 0, onTime: 0, timeEligible: 0, excused: 0, days: 0, qcReviewed: 0, qcPoints: 0, delivered: 0, errors: 0,
})

export function bookOf(dels: readonly Delivery[], qc: readonly QcEntry[], stageOf: ReadonlyMap<string, string>): Book {
  const book: Book = new Map()
  const at = (id: string, day: string): PerfRecord | null => {
    const stage = stageOf.get(id)
    if (!stage) return null
    const days = book.get(id) ?? new Map<string, PerfRecord>()
    book.set(id, days)
    const r = days.get(day) ?? blank(stage)
    days.set(day, r)
    return r
  }
  for (const d of dels) {
    const plan = checkpoints(d.slaH, d.pr)
    for (const st of ASSIGN_STAGES) {
      const id = d.by[st]
      const budget = plan.find((c) => c.stage === st)?.hours
      const h = d.st[st]
      if (!id || !budget || h === undefined) continue
      const r = at(id, iso(d.d))
      if (!r) continue
      r.assigned++
      r.completed++
      r.timeEligible++
      if (h <= budget) r.onTime++
    }
  }
  for (const e of qc) {
    if (e.stage !== 'Search' && e.stage !== 'Typing') continue
    const r = at(e.on, iso(e.d))
    if (!r) continue
    r.qcReviewed++
    r.qcPoints += Math.round(e.score * 10)
    if (e.stage === 'Search') {
      r.delivered++
      if (e.defect) r.errors++
    }
  }
  return book
}

export function recordOf(book: Book, id: string, stage: string, period: string, today: string): PerfRecord {
  const total = blank(stage)
  for (const [day, r] of book.get(id) ?? []) {
    if (!day.startsWith(period) || day > today) continue
    total.assigned += r.assigned
    total.completed += r.completed
    total.onTime += r.onTime
    total.timeEligible += r.timeEligible
    total.excused += r.excused
    total.qcReviewed += r.qcReviewed
    total.qcPoints += r.qcPoints
    total.delivered += r.delivered
    total.errors += r.errors
    if (r.assigned) total.days++
  }
  return total
}

export const keysOf = (r: PerfRecord): Measure[] => Object.keys(WEIGHTS[r.stage] ?? { time: 100 }) as Measure[]

export const weightOf = (r: PerfRecord, k: Measure): number => WEIGHTS[r.stage]?.[k] ?? 0

export function measuresOf(r: PerfRecord): Record<Measure, number | null> {
  return {
    qc: r.qcReviewed ? r.qcPoints / (10 * r.qcReviewed) : null,
    time: r.timeEligible ? (100 * r.onTime) / r.timeEligible : null,
    errors: r.delivered ? (100 * r.errors) / r.delivered : null,
  }
}

export const measureText = (k: Measure, v: number | null): string => (v === null ? '—' : k === 'qc' ? `${v.toFixed(2)} / 5` : `${v.toFixed(1)}%`)

export const noData = (k: Measure, v: number | null): string => (v === null ? 'No data' : measureText(k, v))

export function labelOf(stage: string, k: Measure, nm: Namer): string {
  if (k === 'qc' && stage === 'Search') return `${nm('Search QC')} rating`
  if (k === 'qc' && stage === 'Typing') return `${nm('Typing QC')} rating`
  if (k === 'errors') return `${nm('Search')} errors`
  return k === 'qc' ? 'QC rating' : 'On-time delivery'
}

export function evidenceOf(k: Measure, r: PerfRecord): string {
  if (k === 'qc') return r.qcReviewed ? `${r.qcReviewed} QC reviews` : 'No QC reviews recorded'
  if (k === 'time') return r.timeEligible ? `${r.onTime} of ${r.timeEligible} checkpoint tasks on time` : 'No checkpoint tasks to measure'
  return r.delivered ? `${r.errors} of ${r.delivered} rated searches had a defect` : 'No rated searches recorded'
}

export type Standing = 'good' | 'focus' | 'unavailable'

export function standingOf(k: Measure, v: number | null): Standing {
  if (v === null) return 'unavailable'
  return (k === 'errors' ? v <= TARGET[k] : v >= TARGET[k]) ? 'good' : 'focus'
}

export const goalText = (k: Measure): string => `${k === 'errors' ? 'At most' : 'At least'} ${measureText(k, TARGET[k])}`

export function scoreOf(r: PerfRecord, mode: Mode): number | null {
  if (mode === 'daily') return null
  const rule = RULES[mode]
  if (r.days < rule.days || r.assigned - r.excused < rule.assigned) return null
  const m = measuresOf(r)
  const keys = keysOf(r)
  if (keys.some((k) => m[k] === null)) return null
  const points: Record<Measure, number> = { qc: (m.qc ?? 0) * 20, time: m.time ?? 0, errors: 100 - (m.errors ?? 0) }
  return Math.round(keys.reduce((a, k) => a + (weightOf(r, k) * points[k]) / 100, 0) * 10) / 10
}

export type PillTone = 'good' | 'review' | 'pending'

export function snapshotOf(r: PerfRecord): { tone: PillTone; label: string } {
  const m = measuresOf(r)
  const keys = keysOf(r)
  const words: Record<Measure, string> = { qc: 'quality', time: 'timing', errors: 'search errors' }
  const review = keys.filter((k) => standingOf(k, m[k]) === 'focus')
  if (review.length) return { tone: 'review', label: `Review ${review.map((k) => words[k]).join(' & ')}` }
  if (keys.some((k) => m[k] === null)) return { tone: 'pending', label: 'Awaiting data' }
  return { tone: 'good', label: 'On track' }
}

export const WORKFLOW: Record<string, (nm: Namer) => string> = {
  Search: (nm) => `${nm('Search QC')} rates the ${nm('Search')} work. ${nm('Search')} errors are the defects ${nm('Search QC')} finds.`,
  'Search QC': () => 'Measured on timing.',
  Typing: (nm) => `${nm('Typing QC')} rates the ${nm('Typing')} employee’s work. Timing also counts.`,
  'Typing QC': (nm) => `${nm('Typing QC')} rates ${nm('Typing')} work and is measured on its own timing.`,
  RTS: () => 'Measured on timing only.',
}

const FULL = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

export const monthText = (key: string): string => `${FULL[Number(key.slice(5, 7)) - 1] ?? ''} ${key.slice(0, 4)}`

export const periodText = (key: string): string => (key.length === 4 ? key : monthText(key))

export const isClosed = (period: string, today: string): boolean => period < today.slice(0, period.length)

export interface Ranked<T> {
  row: T
  score: number
  rank: number
}

export function rankRows<T extends { id: string; score: number | null; tie?: number }>(rows: readonly T[]): Ranked<T>[] {
  const scored = rows
    .flatMap((row) => (row.score === null ? [] : [{ row, score: row.score }]))
    .sort((a, b) => b.score - a.score || (b.row.tie ?? 0) - (a.row.tie ?? 0) || a.row.id.localeCompare(b.row.id))
  let rank = 0
  return scored.map((x, i) => {
    const prev = scored[i - 1]
    if (!prev || x.score !== prev.score || (x.row.tie ?? 0) !== (prev.row.tie ?? 0)) rank = i + 1
    return { ...x, rank }
  })
}
