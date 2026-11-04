import type { ClockCfg, NamingRow, StatusRow } from './companyStore'
import type { Dept } from '@/data/types'

export type Where =
  | { kind: 'step'; n: number; of: number }
  | { kind: 'part'; n: number; stage: string }
  | { kind: 'end' }
  | { kind: 'branch' }
  | { kind: 'off' }

export function workflowLine(
  statuses: readonly StatusRow[],
  depts: readonly Dept[],
  naming: readonly NamingRow[],
  clock: ClockCfg,
): Record<string, Where> {
  const line = depts.filter((d) => d.auto)
  const out: Record<string, Where> = {}
  let last: { n: number; stage: string } | null = null
  let ended = false
  for (const [k, [name]] of statuses) {
    const row = naming.find((r) => r.status === k)
    const stage = row?.stage ?? name
    const n = line.findIndex((d) => d.n === stage) + 1
    if (n) {
      out[k] = { kind: 'step', n, of: line.length }
      last = { n, stage: line[n - 1]?.n ?? stage }
    } else if (row && row.stage === null && !ended) {
      out[k] = { kind: 'end' }
      ended = true
    } else if (depts.some((d) => d.n === stage) || stage in clock.pause || name in clock.pause) {
      out[k] = { kind: 'branch' }
    } else {
      out[k] = last && !ended ? { kind: 'part', ...last } : { kind: 'off' }
    }
  }
  return out
}

export const whereText = (w: Where | undefined): string => {
  if (!w) return 'Off the main line'
  if (w.kind === 'step') return `Main line · step ${w.n} of ${w.of}`
  if (w.kind === 'part') return `Main line · part of step ${w.n}, ${w.stage}`
  if (w.kind === 'end') return 'Main line · the end, delivered'
  if (w.kind === 'branch') return 'Exception branch'
  return 'Off the main line'
}

export const clockedStatuses = (statuses: readonly StatusRow[], where: Record<string, Where>): string[] =>
  statuses.filter(([k]) => ['step', 'part', 'branch'].includes(where[k]?.kind ?? 'off')).map(([, [name]]) => name)
