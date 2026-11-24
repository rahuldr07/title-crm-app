import type { Order } from '@/data/types'
import { FACETS, PILL_KEYS, facetCounts, matchesFilters, matchesPill, ownerOf, stageAt, type Facet, type Filters, type OrderViewer, type Signals } from './ordersFilter'

export const FACET_KEY = { stage: 'stage', due: 'dw', with: 'w', client: 'cl', product: 'pr', tier: 'tier', county: 'co', state: 'us', signal: 'sig' } as const satisfies Record<Facet, string>

export type OrderSort = 'due' | 'received' | 'property' | 'client' | 'stage' | 'holder' | 'delivered_at'

export type OrderDir = 'asc' | 'desc'

export interface OrdersQuery {
  view: string
  filters: Filters
  sort: OrderSort
  dir: OrderDir
  offset: number
  after: string | null
  limit: number
  counts: boolean
}

export type OrderCounts = Record<'view' | Facet, Record<string, number>>

export interface OrdersResult {
  rows: Order[]
  total: number
  counts: OrderCounts | null
  next: string | null
}

export interface OrderNeighbours {
  prev: string | undefined
  next: string | undefined
  at: number
  of: number
}

export const MIN_SEARCH = 2

export const MAX_LIMIT = 100

export const viewQuery = (view: string, over: Partial<OrdersQuery> = {}): OrdersQuery => ({ view, filters: {}, sort: 'due', dir: 'asc', offset: 0, after: null, limit: 25, counts: false, ...over })

export const searchOf = (f: Filters): string | undefined => {
  const q = f.query?.trim()
  return q && q.length >= MIN_SEARCH ? q : undefined
}

export interface SeedContext {
  viewer: OrderViewer
  at: Date
  signals: Signals
  nameOf: (id: string) => string
}

const text = (a: string, b: string): number => a.localeCompare(b)

const flip = (n: number, dir: OrderDir): number => (dir === 'desc' ? -n : n)

const tie = (a: Order, b: Order): number => +a.due - +b.due || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)

function order(a: Order, b: Order, q: Pick<OrdersQuery, 'view' | 'sort' | 'dir'>, ctx: SeedContext): number {
  const delivered = (o: Order): number => +(o.sentAt ?? o.recv)
  switch (q.sort) {
    case 'received':
      return flip(+a.recv - +b.recv, q.dir) || (a.id < b.id ? -1 : 1)
    case 'delivered_at':
      return flip(delivered(a) - delivered(b), q.dir) || (a.id < b.id ? -1 : 1)
    case 'property':
      return flip(text(a.prop, b.prop), q.dir) || (a.id < b.id ? -1 : 1)
    case 'client':
      return flip(text(a.cl, b.cl), q.dir) || tie(a, b)
    case 'holder':
      return flip(text(holderName(a, ctx), holderName(b, ctx)), q.dir) || tie(a, b)
    case 'stage':
      return flip(stageAt(a) - stageAt(b), q.dir) || tie(a, b)
    case 'due':
      if (q.view === 'all' && a.done !== b.done) return flip(a.done ? 1 : -1, q.dir)
      if (q.view === 'all' && a.done) return flip(+b.due - +a.due, q.dir) || (a.id < b.id ? -1 : 1)
      return flip(+a.due - +b.due, q.dir) || (a.id < b.id ? -1 : 1)
  }
}

const holderName = (o: Order, ctx: SeedContext): string => {
  const id = ownerOf(o)
  return id ? ctx.nameOf(id) : ''
}

function seedMatches(orders: readonly Order[], q: OrdersQuery, ctx: SeedContext): { ofView: Order[]; matched: Order[]; sorted: Order[]; filters: Filters } {
  const filters = { ...q.filters, query: searchOf(q.filters) ?? '' }
  const matched = orders.filter((o) => matchesFilters(o, filters, ctx.viewer, ctx.at, ctx.signals))
  const inView = matched.filter((o) => matchesPill(o, q.view, ctx.viewer, ctx.at))
  return { ofView: orders.filter((o) => matchesPill(o, q.view, ctx.viewer, ctx.at)), matched, filters, sorted: [...inView].sort((a, b) => order(a, b, q, ctx)) }
}

export function seedList(orders: readonly Order[], q: OrdersQuery, ctx: SeedContext): OrdersResult {
  const { ofView, matched, sorted, filters } = seedMatches(orders, q, ctx)
  const start = q.after !== null ? Number(q.after) || 0 : q.offset
  const rows = sorted.slice(start, start + Math.min(q.limit, MAX_LIMIT))
  const end = start + rows.length
  const counts: OrderCounts | null = q.counts
    ? {
        view: Object.fromEntries(['all', ...PILL_KEYS].map((k) => [k, matched.filter((o) => matchesPill(o, k, ctx.viewer, ctx.at)).length])),
        ...(Object.fromEntries(FACETS.map((f) => [f, facetCounts(ofView, filters, f, ctx.viewer, ctx.at, ctx.signals)])) as Record<Facet, Record<string, number>>),
      }
    : null
  return { rows, total: sorted.length, counts, next: end < sorted.length ? String(end) : null }
}

export function seedNeighbours(orders: readonly Order[], q: OrdersQuery, id: string, ctx: SeedContext): OrderNeighbours {
  const ids = seedMatches(orders, q, ctx).sorted.map((o) => o.id)
  const at = ids.indexOf(id)
  return at < 0 ? { prev: undefined, next: undefined, at: -1, of: ids.length } : { prev: ids[at - 1], next: ids[at + 1], at, of: ids.length }
}
