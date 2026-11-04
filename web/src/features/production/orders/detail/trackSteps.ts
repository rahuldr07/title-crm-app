import type { Assignments } from '@/data/types'
import type { StatusRow } from '@/domain/company/statuses'
import { ASSIGN_STAGES } from '@/data/org'
import { STAGE_STATUS } from '@/domain/assignment/sla'
import type { OrderState } from '@/domain/orders/orderState'
import { stageKind } from '@/domain/orders/statusGlyph'

import type { TrackState } from '@/shared/ui/Track'

export function trackSteps(
  stt: string,
  done: boolean,
  standing: OrderState,
  statuses: readonly StatusRow[],
  assign: Assignments,
  who: (id: string) => string,
): { label: string; state: TrackState; meta?: string }[] {
  const flow = statuses.filter(([code]) => stageKind(code) === 'flow')
  const at = flow.findIndex(([code]) => code === stt)
  if (!done && at < 0) return []
  const stuck = standing === 'paused' || standing === 'late'
  return flow.map(([code, [name]], i) => {
    const state: TrackState = done || i < at ? 'done' : i > at ? 'todo' : stuck ? 'blocked' : 'now'
    const stage = ASSIGN_STAGES.find((s) => STAGE_STATUS[s] === code)
    const owner = stage ? assign[stage] : null
    const why = state === 'blocked' ? (standing === 'late' ? (owner ? 'late' : 'late, nobody on it') : 'paused') : null
    const meta = [owner ? who(owner) : null, why].filter(Boolean).join(' · ')
    return { label: name, state, ...(meta ? { meta } : {}) }
  })
}
