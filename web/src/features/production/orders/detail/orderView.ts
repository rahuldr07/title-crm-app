import { ASSIGN_STAGES } from '@/data/org'
import type { Assignments, ServerOrder, ServerStage } from '@/data/types'
import { STAGE_STATUS } from '@/domain/assignment/sla'
import { statusCode } from '@/domain/clients/clients.map'
import { checkpointClock, type NextStep, type StepContext } from '@/domain/orders/nextStep'
import { stageOfStatus } from '@/domain/orders/orderMoves'
import { spanText } from '@/shared/lib/format'
import type { TrackStep } from '@/shared/ui/Track'
import type { FeedCost, FeedEvent, FeedNote } from './activityFeed'

type Action = NextStep['actions'][number]
type Rated = NonNullable<StepContext['rated']>

const WAIT_CODES: readonly string[] = ['hold', 'doc_req', 'fee_approval', 'eff_date', 'clarification']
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

export interface RailInput {
  srv: ServerOrder
  me: string | null
  title: (key: string) => string
  waitName: (code: string) => string
  rated: Rated | undefined
  now: Date
  waits?: readonly string[]
}

export function railSteps({ srv, me, title, waitName, rated, now, waits = WAIT_CODES }: RailInput): TrackStep[] {
  const code = srv.code
  const closed = code === 'sent' || code === 'canceled'
  const here = hereOf(srv, waits)
  const waiting = waits.includes(code)
  return srv.stages.map((s): TrackStep => {
    const who = s.assignee ? (s.assignee === me ? 'You' : (s.assigneeName ?? undefined)) : undefined
    const by = s.checkpoint ? checkpointClock(s.checkpoint) : ''
    const base = { label: title(s.stage), who }
    if (code === 'sent' || (s.status === 'finished' && s.stage !== here)) {
      const r = rated?.[s.stage as 'search' | 'typing']
      return { ...base, state: 'done', meta: r ? `Rated ${r.score}` : 'Done' }
    }
    if (s.stage === here && !closed) {
      if (waiting) return { ...base, state: 'blocked', tone: 'waiting', meta: `Waiting · ${waitName(code)}` }
      if (s.workingSince) return { ...base, state: 'now', meta: `Working · ${spanText(now.getTime() - s.workingSince.getTime())}` }
      return { ...base, state: 'now', meta: who ? `Not started${by ? ` · by ${by}` : ''}` : 'Nobody yet' }
    }
    return { ...base, state: 'todo', meta: who ? (by ? `By ${by}` : undefined) : 'Nobody yet' }
  })
}

export interface MoveChoice {
  group: 'Back' | 'Waiting' | 'Close it'
  code: string
}

export function moveChoices(srv: Pick<ServerOrder, 'code' | 'resume' | 'stages'>, allowed: readonly string[], waitCodes: readonly string[] = WAIT_CODES): MoveChoice[] {
  const here = hereOf(srv, waitCodes)
  const at = srv.stages.findIndex((s) => s.stage === here)
  const back = srv.stages.slice(0, at).reverse().map((s): MoveChoice => ({ group: 'Back', code: s.stage }))
  const resume = waitCodes.includes(srv.code) && at >= 0 ? [{ group: 'Back' as const, code: here }] : []
  const waits = waitCodes.filter((c) => c !== srv.code).map((c): MoveChoice => ({ group: 'Waiting', code: c }))
  const all: MoveChoice[] = [...resume, ...back, ...waits, { group: 'Close it', code: 'canceled' }]
  return all.filter((c) => allowed.includes(c.code))
}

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

export const feedEvents = (rows: readonly (readonly [Date, string, string, string])[]): FeedEvent[] => rows.map(([at, what, by, detail]) => ({ at, what, by, detail }))

export const seedNotes = (notes: readonly { id: string; at: Date; by: string; text: string }[]): FeedNote[] => notes.map(({ id, at, by, text }) => ({ id, at, by, text }))

export const seedCosts = (costs: readonly { id: string; at: Date; by: string; what: string; amt: number }[], money: (n: number) => string): FeedCost[] =>
  costs.map((c) => ({ id: c.id, at: c.at, by: c.by, kind: c.what, payee: null, amount: money(c.amt) }))

const SECTION: Readonly<Record<string, string>> = {
  details: 'order',
  assignment: 'rail',
  quality: 'work',
  costs: 'charges',
  history: 'activity',
  notes: 'activity',
  county: 'links',
  'county links': 'links',
  documents: 'order',
}

export const sectionOf = (tab: string | undefined): string | null => (tab ? (SECTION[tab.toLowerCase()] ?? null) : null)
