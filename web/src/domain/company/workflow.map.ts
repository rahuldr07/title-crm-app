import type { WaitGrid, WaitWho } from '@/data/workflow'
import type { WireWorkflow } from './workflow.api'
import type { Workflow } from './workflow'

function gridOf(waits: WireWorkflow['waits']): WaitGrid {
  const grid: Partial<Record<string, Partial<Record<string, WaitWho>>>> = {}
  for (const w of waits) grid[w.stage] = { ...grid[w.stage], [w.status]: w.who }
  return grid
}

export const workflowFrom = (w: WireWorkflow): Workflow => ({
  version: w.version,
  statuses: w.statuses.map((s) => ({
    code: s.code,
    name: s.name,
    needsReason: s.needs_reason,
    pausesClock: s.pauses_clock,
    waitingOn: s.waiting_on,
    retired: s.retired,
  })),
  waits: gridOf(w.waits),
  access: w.access.map((a) => ({ stage: a.stage, department: a.department_id, access: a.access })),
  scale: w.scale,
  server: true,
})
