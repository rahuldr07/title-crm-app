import type { ServerOrder } from '@/data/types'
import { checkpointClock, type StepContext } from '@/domain/orders/nextStep'
import { hereOf, WAIT_CODES } from '@/domain/orders/stepView'
import { spanText } from '@/shared/lib/format'
import type { TrackStep } from '@/shared/ui/Track'
import type { FeedCost, FeedEvent, FeedNote } from './activityFeed'

type Rated = NonNullable<StepContext['rated']>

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
    const open = { ...base, ...(by ? { by } : {}) }
    if (s.stage === here && !closed) {
      if (waiting) return { ...open, state: 'blocked', tone: 'waiting', meta: `Waiting · ${waitName(code)}` }
      if (s.workingSince) return { ...open, state: 'now', meta: `Working · ${spanText(now.getTime() - s.workingSince.getTime())}` }
      return { ...open, state: 'now', meta: who ? 'Not started' : 'Nobody yet' }
    }
    return { ...open, state: 'todo', meta: who ? undefined : 'Nobody yet' }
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
