import { fmtDate, parseIso } from '@/shared/lib/format'
import type { ReportKind, WireReport } from '@/domain/reports/reports.api'

type Column = WireReport['columns'][number]
type Cell = string | number | null


const SERVER_TABS: { kind: ReportKind; title: string; cap?: string }[] = [
  { kind: 'received_delivered', title: 'Received' },
  { kind: 'turnaround', title: 'Turnaround' },
  { kind: 'productivity', title: 'By staff' },
  { kind: 'aging', title: 'Aging' },
  { kind: 'sla_breaches', title: 'SLA breaches' },
  { kind: 'quality', title: 'Quality', cap: 'quality.view' },
  { kind: 'revenue', title: 'Money', cap: 'pricing' },
]

export const tabsFor = (can: (cap: string) => boolean) => SERVER_TABS.filter((t) => !t.cap || can(t.cap))

const BUCKETS: Record<string, string> = {
  under_1_day: 'Under 1 day',
  '1_to_2_days': '1 to 2 days',
  '2_to_3_days': '2 to 3 days',
  '3_to_7_days': '3 to 7 days',
  over_7_days: 'Over 7 days',
}

const GROUPS: Record<string, string> = { staff: 'person', bucket: 'age' }

export const groupText = (group: string): string => GROUPS[group] ?? group

const codeText = (v: string): string =>
  v
    .split('_')
    .map((w, i) => (w === 'qc' ? 'QC' : i === 0 ? w.charAt(0).toUpperCase() + w.slice(1) : w))
    .join(' ')

const isoDay = /^\d{4}-\d{2}-\d{2}$/

export function cellText(kind: Column['kind'], v: Cell, key = '', stageName: (key: string) => string = (k) => k): string {
  if (v === null || v === undefined || v === '') return '—'
  if (kind === 'text' && key === 'bucket' && typeof v === 'string') return BUCKETS[v] ?? v
  if (kind === 'text' && typeof v === 'string' && (key === 'stage' || key === 'name')) {
    const named = stageName(v)
    if (named !== v) return named
    if (key === 'stage') return codeText(v)
  }
  if (kind === 'text' && typeof v === 'string' && isoDay.test(v)) return fmtDate(parseIso(v))
  if (kind === 'bps') return `${(Number(v) / 100).toFixed(1)}%`
  if (kind === 'money') return `$${Number(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
  if (kind === 'hours') return Number(v).toLocaleString('en-US', { maximumFractionDigits: 2 })
  if (kind === 'count') return Number(v).toLocaleString('en-US')
  return String(v)
}

export const windowed = (kind: ReportKind): boolean => kind !== 'aging'
