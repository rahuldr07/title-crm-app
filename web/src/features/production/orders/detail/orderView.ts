import type { ServerOrder } from '@/data/types'
import { checkpointInstant, checkpointWhen, type StepContext } from '@/domain/orders/nextStep'
import { hereOf, WAIT_CODES } from '@/domain/orders/stepView'
import { spanText } from '@/shared/lib/format'
import type { TrackStep } from '@/shared/ui/Track'
import type { FeedCost, FeedEvent, FeedNote } from './activityFeed'

type Rated = NonNullable<StepContext['rated']>

export interface RailInput {
  srv: ServerOrder
  me: string | null
  title: (key: string) => string
  rated: Rated | undefined
  now: Date
  seed?: boolean
  waits?: readonly string[]
}

export function railSteps({ srv, me, title, rated, now, seed = false, waits = WAIT_CODES }: RailInput): TrackStep[] {
  const ref = seed ? checkpointInstant(now) : now
  const code = srv.code
  const closed = code === 'sent' || code === 'canceled'
  const here = hereOf(srv, waits)
  const waiting = waits.includes(code)
  return srv.stages.map((s): TrackStep => {
    const who = s.assignee ? (s.assignee === me ? 'You' : (s.assigneeName ?? undefined)) : undefined
    const when = s.checkpoint ? checkpointWhen(s.checkpoint, ref) : null
    const base = { label: title(s.stage), who }
    if (code === 'sent' || (s.status === 'finished' && s.stage !== here)) {
      const r = rated?.[s.stage as 'search' | 'typing']
      return { ...base, state: 'done', meta: r ? `Rated ${r.score}` : 'Done' }
    }
    const open = { ...base, ...(when ? { by: `${when.text} · ${when.late ? when.left.replace(' ago', ' late') : when.left}`, late: when.late && !waiting } : {}) }
    if (s.stage === here && !closed) {
      if (waiting) return { ...open, state: 'blocked', tone: 'waiting', meta: 'Waiting' }
      if (s.workingSince) return { ...open, state: 'now', meta: `Working · ${spanText(now.getTime() - s.workingSince.getTime())}` }
      return { ...open, state: 'now', meta: who ? (seed ? 'In progress' : 'Not started') : 'Nobody yet' }
    }
    return { ...open, state: 'todo', meta: who ? undefined : 'Nobody yet' }
  })
}

export interface MoveChoice {
  group: 'Skip' | 'Back' | 'Waiting' | 'Close it'
  code: string
}

export function moveChoices(srv: Pick<ServerOrder, 'code' | 'resume' | 'stages'>, allowed: readonly string[], waitCodes: readonly string[] = WAIT_CODES): MoveChoice[] {
  const here = hereOf(srv, waitCodes)
  const at = srv.stages.findIndex((s) => s.stage === here)
  const back = srv.stages.slice(0, at).reverse().map((s): MoveChoice => ({ group: 'Back', code: s.stage }))
  const waiting = waitCodes.includes(srv.code)
  const ahead = waiting || at < 0 ? undefined : srv.stages[at + 1]?.stage
  const skip = ahead ? [{ group: 'Skip' as const, code: ahead }] : []
  const resume = waiting && at >= 0 ? [{ group: 'Back' as const, code: here }] : []
  const waits = waitCodes.filter((c) => c !== srv.code).map((c): MoveChoice => ({ group: 'Waiting', code: c }))
  const all: MoveChoice[] = [...skip, ...resume, ...back, ...waits, { group: 'Close it', code: 'canceled' }]
  return all.filter((c) => allowed.includes(c.code))
}

export const feedEvents = (rows: readonly (readonly [Date, string, string, string])[]): FeedEvent[] => rows.map(([at, what, by, detail]) => ({ at, what, by, detail }))

export const seedNotes = (notes: readonly { id: string; at: Date; by: string; text: string }[]): FeedNote[] => notes.map(({ id, at, by, text }) => ({ id, at, by, text }))

export const seedCosts = (costs: readonly { id: string; at: Date; by: string; what: string; amt: number }[], money: (n: number) => string): FeedCost[] =>
  costs.map((c) => ({ id: c.id, at: c.at, by: c.by, kind: c.what, payee: null, amount: money(c.amt) }))

export const ORDER_TABS = ['Details', 'Pricing', 'QC Rating', 'Documents', 'Credit Card', 'History', 'Notes', 'County Links'] as const

export type OrderTab = (typeof ORDER_TABS)[number]

const OLD_TABS: Readonly<Record<string, OrderTab>> = {
  assignment: 'Details',
  quality: 'QC Rating',
  qc: 'QC Rating',
  costs: 'Credit Card',
  charges: 'Credit Card',
  county: 'County Links',
}

export function tabOf(asked: string | undefined, pricing: boolean): OrderTab {
  const key = (asked ?? '').toLowerCase()
  const tab = ORDER_TABS.find((t) => t.toLowerCase() === key) ?? OLD_TABS[key] ?? 'Details'
  return tab === 'Pricing' && !pricing ? 'Details' : tab
}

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
