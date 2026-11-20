import { ASSIGN_STAGES } from '@/data/org'
import type { Exception } from '@/domain/assignment/engine'
import { orderPlan } from '@/domain/assignment/sla'
import { orderAsEdited, orderById, type EditedOrder } from './orders'
import { matchesPill, stageAt } from './ordersFilter'

export const SOON_MS = 4 * 3600_000

export interface Unplaced {
  id: string
  order: EditedOrder | undefined
  stages: Exception[]
  first: Exception
  startNow: boolean
  by: Date | null
  behind: boolean
  urgent: boolean
}

const LEAD = { id: '', lead: true, qc: false }

export function unplacedOrders(list: readonly Exception[], at: Date): Unplaced[] {
  const byOrder = new Map<string, Exception[]>()
  for (const e of list) byOrder.set(e.o.id, [...(byOrder.get(e.o.id) ?? []), e])
  return [...byOrder].map(([id, raw]): Unplaced => {
    const base = orderById(id)
    const order = base ? orderAsEdited(base) : undefined
    const stages = [...raw].sort((a, b) => ASSIGN_STAGES.indexOf(a.stage) - ASSIGN_STAGES.indexOf(b.stage))
    const startNow = !!order && matchesPill(order, 'nobody', LEAD, at) && stages.some((e) => e.stage === ASSIGN_STAGES[stageAt(order)])
    const first = (startNow && order ? stages.find((e) => e.stage === ASSIGN_STAGES[stageAt(order)]) : undefined) ?? stages[0]!
    const cp = order ? orderPlan(order).rows.find((r) => r.stage === first.stage) : undefined
    const by = cp?.at ?? null
    const behind = !!cp?.behind
    return { id, order, stages, first, startNow, by, behind, urgent: startNow && (behind || (!!by && +by - +at <= SOON_MS)) }
  })
}

const when = (u: Unplaced): number => +(u.by ?? u.order?.due ?? 0)

export const inUrgency = (rows: readonly Unplaced[]): Unplaced[] => [...rows].sort((a, b) => Number(b.behind) - Number(a.behind) || when(a) - when(b))

export const unplacedCounts = (rows: readonly Unplaced[]) => ({
  orders: rows.length,
  stages: rows.reduce((n, r) => n + r.stages.length, 0),
  startNow: rows.filter((r) => r.startNow).length,
  urgent: rows.filter((r) => r.urgent).length,
})

export const serverUrgent = (stages: readonly { order_id: string; checkpoint_at: string | null }[], at: Date): number =>
  new Set(stages.filter((s) => !!s.checkpoint_at && Date.parse(s.checkpoint_at) - +at <= SOON_MS).map((s) => s.order_id)).size
