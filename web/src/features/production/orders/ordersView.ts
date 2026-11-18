import type { Order } from '@/data/types'
import { curIdx } from '@/domain/assignment/sla'
import { FACETS, type Facet, type Filters } from '@/domain/orders/ordersFilter'
import { byDue } from './orderBoard'
import { SEP, type Key, type OrdersView } from './ordersSearch'

export const FACET_KEY: Record<Facet, Key> = { stage: 'stage', due: 'dw', with: 'w', client: 'cl', product: 'pr', tier: 'tier', county: 'co', state: 'us', signal: 'sig' }

const SAVED_KEYS: readonly Key[] = ['pill', 'stage', 'dw', 'w', 'cl', 'pr', 'tier', 'co', 'us', 'sig', 'q', 'sort']

export const listOf = (s: string | undefined): string[] => (s ? s.split(SEP) : [])

export const joinList = (xs: readonly string[]): string => xs.join(SEP)

export const filtersOf = (v: OrdersView, query: string): Filters => ({
  query,
  ...Object.fromEntries(FACETS.flatMap((f) => (v[FACET_KEY[f]] ? [[f, listOf(v[FACET_KEY[f]])]] : []))),
})

export const savedSearch = (v: OrdersView): Record<string, string> =>
  Object.fromEntries(SAVED_KEYS.flatMap((k) => (v[k] ? [[k, v[k]]] : [])))

export const sameSearch = (a: Record<string, string>, b: Record<string, string>): boolean => {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)])
  return [...keys].every((k) => (a[k] ?? '') === (b[k] ?? ''))
}

export const SORTS = [
  ['due', 'Due first'],
  ['newest', 'Newest'],
  ['stage', 'Stage'],
  ['client', 'Client'],
] as const

export function sortOrders<T extends Order>(orders: readonly T[], sort: string | undefined): T[] {
  const due = byDue(orders)
  if (sort === 'newest') return [...orders].sort((a, b) => +b.recv - +a.recv)
  if (sort === 'stage') return due.sort((a, b) => curIdx(a) - curIdx(b))
  if (sort === 'client') return due.sort((a, b) => a.cl.localeCompare(b.cl))
  return due
}

let last: OrdersView = {}

export const rememberOrdersView = ({ peek: _open, ...view }: OrdersView): void => {
  last = view
}

export const lastOrdersView = (): OrdersView => last
