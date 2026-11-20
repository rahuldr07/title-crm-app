import type { Order } from '@/data/types'
import type { OrderEvent } from '@/domain/orders/orders'
import { r2 } from '@/shared/lib/format'
import { slaRuleFor, slaText } from '@/domain/assignment/sla'

export type HistoryRow = [Date, string, string, string]

export const costTotalOf = (costs: readonly { amt: number }[]): number =>
  r2(costs.reduce((a, c) => a + c.amt, 0))

export function historyRows(received: Pick<Order, 'recv' | 'due' | 'cl' | 'pr'>, events: readonly OrderEvent[]): HistoryRow[] {
  return [
    [received.recv, 'Order received', 'system', `${received.cl} · ${received.pr}`],
    [received.recv, 'Due date set', 'system', slaText(slaRuleFor(received.cl, received.pr), received.due, 'Due ')],
    ...events.map((e): HistoryRow => [e.at, e.what, e.by || '—', e.detail]),
  ]
}

export { planAssignAll, type AssignAllPlan } from '@/domain/assignment/assignAll'
