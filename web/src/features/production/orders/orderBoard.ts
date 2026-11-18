import { ASSIGN_STAGES } from '@/data/org'
import type { Order, OrderStatus } from '@/data/types'
import { STAGE_STATUS, curStageOf } from '@/domain/assignment/sla'
import { stageName } from '@/domain/company/naming'
import { currentStatuses, type StatusRow } from '@/domain/company/statuses'
import { orderAsEdited, orderById, type EditedOrder, type OrderActor } from '@/domain/orders/orders'
import { finishStage, setOrderField } from '@/domain/orders/orderWrites'
import { statusRefusal } from '@/domain/orders/statusMoves'
import { stageKind } from '@/domain/orders/statusGlyph'
import type { BoardLane, MoveResult } from '@/shared/lib/kanban'
import { fmtDate } from '@/shared/lib/format'

const ON_SERVER_BOARD = 'This order is on the server, so move it from its own page, where the server checks the move.'

export function nobodyOn(o: Pick<Order, 'a' | 'id'>, stage: string | null): string | null {
  return stage && !o.a[stage] ? `Nobody is on ${stageName(stage)} for ${o.id} yet, so assign someone first.` : null
}

function onwardOf(o: EditedOrder): { stage: string; to: OrderStatus } | null {
  if (o.done) return null
  const stage = curStageOf(o)
  if (!stage || STAGE_STATUS[stage] !== o.stt) return null
  const next = ASSIGN_STAGES[ASSIGN_STAGES.indexOf(stage) + 1]
  return { stage, to: next ? (STAGE_STATUS[next] ?? 'sent') : 'sent' }
}

export function boardColumns(statuses: readonly StatusRow[], held: readonly string[]): StatusRow[] {
  return statuses.filter(([code]) => stageKind(code) === 'flow' || (stageKind(code) === 'waiting' && held.includes(code)))
}

export const retiredRefusal = (o: Pick<Order, 'stt'>, to: string, retired: readonly string[], name: string): string | null =>
  to !== o.stt && retired.includes(to) ? `${name} is retired, so no order moves into it; its column stays while orders still wait there.` : null

export function boardRefusal(actor: OrderActor, o: EditedOrder, to: string): string | null {
  if (to === o.stt) return null
  if (o.srv) return ON_SERVER_BOARD
  if (!currentStatuses().some(([k]) => k === to)) return 'That column is not a status an order can be in.'
  const onward = onwardOf(o)
  if (onward && onward.to === to) return nobodyOn(o, onward.stage) ?? statusRefusal(actor, o.id, to)
  return statusRefusal(actor, o.id, to)
}

export function moveOnBoard(actor: OrderActor, id: string, to: string): string | null {
  const base = orderById(id)
  if (!base) return 'That order is not here.'
  const o = orderAsEdited(base)
  const refused = boardRefusal(actor, o, to)
  if (refused) return refused
  if (to === o.stt) return null
  if (onwardOf(o)?.to === to) {
    const r = finishStage(actor, id)
    return r.done ? null : r.why
  }
  return setOrderField(actor, id, 'stt', to as OrderStatus)
}

export function boardMove(actor: OrderActor, id: string, to: string): MoveResult {
  const base = orderById(id)
  const before = base ? orderAsEdited(base) : null
  const finishing = !!before && onwardOf(before)?.to === to
  const refused = moveOnBoard(actor, id, to)
  if (refused || !before) return refused
  const from = before.stt
  return { undo: finishing || statusRefusal(actor, id, from) !== null ? null : () => setOrderField(actor, id, 'stt', from) }
}

const FOLD: Readonly<Record<string, string>> = { wip: 'search', upload: 'rts' }

export const boardColumnOf = (o: Pick<Order, 'stt'>): string => FOLD[o.stt] ?? o.stt

export function boardLanes(columns: readonly StatusRow[]): BoardLane[] {
  const flow = columns.flatMap(([c]) => (stageKind(c) === 'flow' && !FOLD[c] ? [c] : []))
  const waiting = columns.flatMap(([c]) => (stageKind(c) === 'waiting' ? [c] : []))
  return [
    { key: 'work', label: 'In work', columns: flow },
    { key: 'waiting', label: 'Waiting', tone: 'waiting', columns: waiting },
  ]
}

export const asksReason = (o: Pick<Order, 'stt'>, to: string): boolean => to !== o.stt && stageKind(to) === 'waiting'

export const byDue = <T extends Pick<Order, 'due' | 'done'>>(orders: readonly T[]): T[] =>
  [...orders].sort((a, b) => (a.done ? 1 : 0) - (b.done ? 1 : 0) || (a.done ? +b.due - +a.due : +a.due - +b.due))

const WORDS: Record<number, string> = { [-1]: 'Yesterday', 0: 'Today', 1: 'Tomorrow' }

export function cardDay(at: Date, ref: Date): string {
  const day = (d: Date) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())
  return WORDS[Math.round((day(at) - day(ref)) / 864e5)] ?? fmtDate(at)
}
