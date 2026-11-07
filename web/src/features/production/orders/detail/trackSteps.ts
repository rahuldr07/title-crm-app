import type { Assignments } from '@/data/types'
import type { StatusRow } from '@/domain/company/statuses'
import { ASSIGN_STAGES } from '@/data/org'
import { STAGE_STATUS } from '@/domain/assignment/sla'
import type { OrderState } from '@/domain/orders/orderState'
import { stageKind } from '@/domain/orders/statusGlyph'

import type { TrackState } from '@/shared/ui/Track'

const ALIAS: Record<string, string> = { wip: 'search' }

export function trackSteps(
  stt: string,
  done: boolean,
  standing: OrderState,
  statuses: readonly StatusRow[],
  assign: Assignments,
  who: (id: string) => string,
  was?: string,
): { label: string; state: TrackState; meta?: string }[] {
  const name = (code: string) => statuses.find(([c]) => c === code)?.[1][0] ?? code
  if (stt === 'canc' || stt === 'canceled') return []
  const kind = stageKind(stt)
  const on = ASSIGN_STAGES.findIndex((g) => STAGE_STATUS[g] === (ALIAS[stt] ?? (kind === 'waiting' && was ? was : stt)))
  const last = ASSIGN_STAGES.reduce((n, g, i) => (assign[g] ? i : n), 0)
  const at = done || kind === 'end' || stt === 'upload' ? ASSIGN_STAGES.length : on >= 0 ? on : last
  const held = stt === 'docreq' ? assign['Doc Req'] : null
  const side = kind === 'waiting' ? name(stt) : stt in ALIAS ? name(stt) : null
  const stuck = kind === 'waiting' || standing === 'paused' || standing === 'late'
  return ASSIGN_STAGES.map((stage, i) => {
    const state: TrackState = i < at ? 'done' : i > at ? 'todo' : stuck ? 'blocked' : 'now'
    const owner = i === at && held ? null : assign[stage]
    const why = i !== at ? null : side ?? (state === 'blocked' ? (standing === 'late' ? (owner ? 'late' : 'late, nobody on it') : 'paused') : null)
    const meta = [owner ? who(owner) : null, why, i === at && held ? who(held) : null].filter(Boolean).join(' · ')
    return { label: name(STAGE_STATUS[stage] ?? stage), state, ...(meta ? { meta } : {}) }
  })
}
