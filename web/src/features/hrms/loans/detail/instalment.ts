import { runClosed, runStateOf, type RunRecord } from '@/domain/payroll/payruns'
import type { ScheduleRow } from '@/domain/loans/loans'
import type { ChipKind } from '@/data/types'

export function instalmentStatus(r: Pick<ScheduleRow, 'status' | 'mn'>, runs: Record<string, RunRecord>): [string, ChipKind] {
  if (r.status === 'due') return ['Due next', 'r']
  if (r.status === 'upcoming') return ['Upcoming', 'n']
  const run = r.mn ? runs[r.mn] : undefined
  return run && !runClosed(run.state) ? [`In the ${r.mn} run, ${runStateOf(run.state)[0].toLowerCase()}`, 'b'] : ['Paid', 'v']
}
