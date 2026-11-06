import type { Order } from '@/data/types'
import { iso } from '@/shared/lib/format'
import { now } from '@/shared/lib/clock'
import { curStageOf, orderAtRisk } from '@/domain/assignment/sla'
import { isOpen, orderState, type OrderState } from './orderState'

export interface OrdersFilter {
  stages: string[]
  clients: string[]
  products: string[]
  dept: string
  staff: string
  due: string
  county: string
  window: string
  owner: string
  pill: string
  query: string
}

export type Skip = 'stage' | 'cl' | 'pr' | 'co'

export const DUE_WINDOWS = [
  ['late', 'Past due'],
  ['soon', 'Within 4 h'],
  ['today', 'Today'],
  ['later', 'Later'],
] as const

export const countyKey = (o: Pick<Order, 'co' | 'st'>): string => (o.co ? `${o.co}, ${o.st}` : '')

export const ownerOf = (o: Order): string | undefined => {
  const stage = curStageOf(o)
  return stage ? (o.a[stage] ?? undefined) : undefined
}

const inWindow = (o: Order, window: string): boolean => {
  const state = orderState(o)
  if (window === 'late' || window === 'soon') return state === window
  const today = iso(now())
  const day = iso(o.due)
  return window === 'today' ? day === today : day > today
}

const stateOf = (o: Order): OrderState | 'risk' => {
  const atRisk = o.srv ? o.srv.slaStanding === 'at_risk' : orderAtRisk(o)
  return orderState(o) === 'open' && atRisk ? 'risk' : orderState(o)
}

export const searchText = (o: Order): string => `${o.id} ${o.prop} ${o.cl} ${o.co} ${o.st} ${o.pr}`

export const matchesQuery = (o: Order, query: string): boolean =>
  searchText(o).toLowerCase().includes(query.trim().toLowerCase())

export const facetOk = (o: Order, f: OrdersFilter, skip?: Skip): boolean =>
  (f.staff === 'all' || Object.values(o.a).includes(f.staff)) &&
  (f.dept === 'all' || !!o.a[f.dept]) &&
  (skip === 'pr' || !f.products.length || f.products.includes(o.pr)) &&
  (skip === 'cl' || !f.clients.length || f.clients.includes(o.cl)) &&
  (skip === 'stage' || !f.stages.length || f.stages.includes(o.stt)) &&
  (f.due === 'all' || iso(o.due) === f.due) &&
  (skip === 'co' || f.county === 'all' || countyKey(o) === f.county) &&
  (f.window === 'all' || inWindow(o, f.window)) &&
  (f.owner === 'all' || ownerOf(o) === f.owner)

export const DEFAULT_PILL = 'open'

export const ORDER_PILLS = [
  ['open', 'Open'],
  ['late', 'Late'],
  ['soon', 'Due soon'],
  ['done', 'Delivered'],
  ['all', 'All'],
  ['paused', 'Paused'],
  ['canceled', 'Cancelled'],
] as const

export const pillKeys = (o: Order): string[] => (isOpen(o) ? ['open', stateOf(o)] : [stateOf(o)])

export const viewOk = (o: Order, f: OrdersFilter): boolean =>
  (f.pill === 'all' || pillKeys(o).includes(f.pill)) && matchesQuery(o, f.query)
