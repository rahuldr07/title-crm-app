import { FACETS, type Facet, type Filters } from '@/domain/orders/ordersFilter'
import type { OrderDir, OrderSort, OrdersQuery } from '@/domain/orders/ordersQuery'
import { SEP, type Key, type OrdersView } from './ordersSearch'

export const FACET_KEY: Record<Facet, Key> = { stage: 'stage', due: 'dw', with: 'w', client: 'cl', product: 'pr', tier: 'tier', county: 'co', state: 'us', signal: 'sig' }

const SAVED_KEYS: readonly Key[] = ['scope', 'pill', 'stage', 'dw', 'w', 'cl', 'pr', 'tier', 'co', 'us', 'sig', 'q', 'sort', 'dir']

const listOf = (s: string | undefined): string[] => (s ? s.split(SEP) : [])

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
  ['property', 'Property'],
  ['holder', 'With'],
  ['delivered', 'Recently delivered'],
] as const

const SORT_OF: Readonly<Record<string, readonly [OrderSort, OrderDir]>> = {
  due: ['due', 'asc'],
  newest: ['received', 'desc'],
  stage: ['stage', 'asc'],
  client: ['client', 'asc'],
  property: ['property', 'asc'],
  holder: ['holder', 'asc'],
  delivered: ['delivered_at', 'desc'],
}

const RECORD_SORTED: readonly string[] = ['delivered', 'finished']

const SORT_URL = Object.fromEntries(Object.entries(SORT_OF).map(([key, [sort]]) => [sort, key]))

export const homeSort = (pill: string): string => (RECORD_SORTED.includes(pill) ? 'delivered' : 'due')

export function queryOf(v: OrdersView, pill: string, limit: number, offset: number, query = v.q ?? ''): OrdersQuery {
  const [sort, home] = SORT_OF[v.sort ?? homeSort(pill)] ?? SORT_OF.due!
  return { view: pill, filters: filtersOf(v, query), sort, dir: v.dir === 'asc' || v.dir === 'desc' ? v.dir : home, offset, after: null, limit, counts: true }
}

export function viewOf(q: OrdersQuery, home: string, size: number): OrdersView {
  const key = SORT_URL[q.sort] ?? 'due'
  const page = Math.floor(q.offset / size) + 1
  const entries: [string, string | undefined][] = [
    ['pill', q.view === home ? undefined : q.view],
    ...FACETS.map((f): [string, string | undefined] => [FACET_KEY[f], q.filters[f]?.length ? joinList(q.filters[f]) : undefined]),
    ['q', q.filters.query?.trim() || undefined],
    ['sort', key === homeSort(q.view) ? undefined : key],
    ['dir', q.dir === SORT_OF[key]?.[1] ? undefined : q.dir],
    ['p', page > 1 ? String(page) : undefined],
  ]
  return Object.fromEntries(entries.filter(([, value]) => value))
}

let last: OrdersView = {}

export const rememberOrdersView = ({ peek: _open, ...view }: OrdersView): void => {
  last = view
}

export const lastOrdersView = (): OrdersView => last

const LIST_KEEP_MS = 600_000
let listed: { query: OrdersQuery; owner: string; at: number } | undefined

export const rememberOrderList = (query: OrdersQuery, owner: string): void => {
  listed = { query, owner, at: performance.now() }
}

export const rememberedList = (owner: string): OrdersQuery | undefined =>
  listed && listed.owner === owner && performance.now() - listed.at <= LIST_KEEP_MS ? listed.query : undefined

declare module '@tanstack/react-router' {
  interface HistoryState {
    orderList?: boolean
  }
}
