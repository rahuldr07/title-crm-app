import { ASSIGN_STAGES } from '@/data/org'
import type { Assignments, ServerOrder, ServerStage } from '@/data/types'
import { STAGE_STATUS } from '@/domain/assignment/sla'
import { statusCode } from '@/domain/clients/clients.map'
import type { NextStep, StepContext } from '@/domain/orders/nextStep'
import { stageOfStatus } from '@/domain/orders/orderMoves'

type Action = NextStep['actions'][number]
type Rated = NonNullable<StepContext['rated']>

export const WAIT_CODES: readonly string[] = ['hold', 'doc_req', 'fee_approval', 'eff_date', 'clarification']
const CHECKED: Readonly<Record<string, 'search' | 'typing'>> = { search_qc: 'search', typing_qc: 'typing' }

export const stageKeyOf = (name: string): string => statusCode(STAGE_STATUS[name] ?? name)
export const stageNameOf = (key: string): string => ASSIGN_STAGES.find((s) => stageKeyOf(s) === key) ?? key
export const checkedBy = (stage: string | null): 'search' | 'typing' | null => (stage ? (CHECKED[stage] ?? null) : null)

export interface SeedShape {
  stt: string
  a: Assignments
  was?: string | undefined
  at: number
  checkpoints: Readonly<Record<string, Date>>
  name: (id: string) => string
  waits?: readonly string[]
}

export function seedServer(o: SeedShape): ServerOrder {
  const stages = ASSIGN_STAGES.map((name, i): ServerStage => {
    const who = o.a[name] ?? null
    const done = i < o.at
    return {
      stage: stageKeyOf(name),
      name,
      status: done ? 'finished' : who ? 'assigned' : 'unplaced',
      checkpoint: o.checkpoints[name] ?? null,
      finished: null,
      finishedBy: done ? who : null,
      assignee: who,
      assigneeName: who ? o.name(who) : null,
      workingSince: null,
    }
  })
  const code = statusCode(o.stt)
  return {
    uuid: '',
    version: 0,
    code,
    resume: (o.waits ?? WAIT_CODES).includes(code) ? (o.was ? statusCode(o.was) : stageKeyOf(ASSIGN_STAGES[o.at] ?? 'Search')) : null,
    standing: 'open',
    slaStanding: null,
    tier: 'standard',
    promiseHours: 0,
    turnaroundHours: 0,
    clientId: '',
    productId: '',
    feeText: null,
    dueIso: '',
    pausedIso: null,
    stages,
    cancelReason: null,
    cancelNote: null,
    reopenReason: null,
    reopenNote: null,
    waiting: null,
    holder: null,
    sentBack: false,
    charges: 0,
    viewer: null,
  }
}

const SEED_OFF = new Set<Action['key']>(['start', 'pause', 'upload'])

export function seedStep(step: NextStep): NextStep {
  const actions = step.actions.filter((a) => !SEED_OFF.has(a.key))
  if (actions.some((a) => a.primary)) return { ...step, actions }
  const first = actions.findIndex((a) => a.key === 'finish' || a.key === 'mark-sent')
  return { ...step, actions: actions.map((a, i): Action => (i === first ? { ...a, primary: true } : a)) }
}

export const seedCaps = (can: (cap: string) => boolean): Set<string> =>
  new Set([...(can('all') ? ['orders.move', 'quality.rate'] : []), ...(can('assign') ? ['assign.manage'] : [])])

export const hereOf = (srv: Pick<ServerOrder, 'code' | 'resume'>, waits: readonly string[] = WAIT_CODES): string => (srv.resume && waits.includes(srv.code) ? srv.resume : stageOfStatus(srv.code))

export function seedRated(ratings: Readonly<Record<string, { scores: Partial<Record<string, number>>; by: string }>>, name: (id: string) => string): Rated {
  const out: Rated = {}
  for (const [stage, key] of [['Search', 'search'], ['Typing', 'typing']] as const) {
    const r = ratings[stage]
    const scores = r ? Object.values(r.scores).filter((v): v is number => typeof v === 'number') : []
    if (r && scores.length) out[key] = { score: Math.min(...scores), by: name(r.by) }
  }
  return out
}

export function serverRated(list: readonly { stage: string; score: number; rater_id: string }[], name: (id: string) => string): Rated {
  const out: Rated = {}
  for (const r of list) if (r.stage === 'search' || r.stage === 'typing') out[r.stage] = { score: r.score, by: name(r.rater_id) }
  return out
}
