import type { Order } from '@/data/types'
import { iso } from '@/shared/lib/format'
import { orderAtRisk } from '@/domain/assignment/sla'
import { orderState, type OrderState } from './orderState'

export interface OrdersFilter {
  stages: string[]
  clients: string[]
  products: string[]
  dept: string
  staff: string
  due: string
  pill: string
  query: string
}

export type Skip = 'stage' | 'cl' | 'pr'

export const stateOf = (o: Order): OrderState | 'risk' => {
  const atRisk = o.srv ? o.srv.slaStanding === 'at_risk' : orderAtRisk(o)
  return orderState(o) === 'open' && atRisk ? 'risk' : orderState(o)
}

export const matchesQuery = (o: Order, query: string): boolean =>
  `${o.id} ${o.prop} ${o.cl} ${o.co} ${o.st} ${o.pr}`.toLowerCase().includes(query.trim().toLowerCase())

export const facetOk = (o: Order, f: OrdersFilter, skip?: Skip): boolean =>
  (f.staff === 'all' || Object.values(o.a).includes(f.staff)) &&
  (f.dept === 'all' || !!o.a[f.dept]) &&
  (skip === 'pr' || !f.products.length || f.products.includes(o.pr)) &&
  (skip === 'cl' || !f.clients.length || f.clients.includes(o.cl)) &&
  (skip === 'stage' || !f.stages.length || f.stages.includes(o.stt)) &&
  (f.due === 'all' || iso(o.due) === f.due)

export const viewOk = (o: Order, f: OrdersFilter): boolean =>
  (f.pill === 'all' || stateOf(o) === f.pill) && matchesQuery(o, f.query)
