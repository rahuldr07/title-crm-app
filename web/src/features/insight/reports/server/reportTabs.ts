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

export function cellText(kind: Column['kind'], v: Cell): string {
  if (v === null || v === undefined || v === '') return '—'
  if (kind === 'bps') return `${(Number(v) / 100).toFixed(1)}%`
  if (kind === 'money') return `$${Number(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
  if (kind === 'hours') return Number(v).toLocaleString('en-US', { maximumFractionDigits: 2 })
  if (kind === 'count') return Number(v).toLocaleString('en-US')
  return String(v)
}
