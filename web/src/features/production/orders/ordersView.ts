import type { Order } from '@/data/types'
import { curIdx } from '@/domain/assignment/sla'
import { FACETS, type Facet, type Filters } from '@/domain/orders/ordersFilter'
import { byDue } from './orderBoard'

export type OrdersView = {
  pill?: string
  stage?: string
  dw?: string
  w?: string
  cl?: string
  pr?: string
  tier?: string
  co?: string
  us?: string
  sig?: string
  q?: string
  sort?: string
  peek?: string
  view?: string
  p?: string
}

type Key = Exclude<keyof OrdersView, 'p'>

const KEYS: readonly Key[] = ['pill', 'stage', 'dw', 'w', 'cl', 'pr', 'tier', 'co', 'us', 'sig', 'q', 'sort', 'peek', 'view']

export const FACET_KEY: Record<Facet, Key> = { stage: 'stage', due: 'dw', with: 'w', client: 'cl', product: 'pr', tier: 'tier', county: 'co', state: 'us', signal: 'sig' }

const SAVED_KEYS: readonly Key[] = ['pill', 'stage', 'dw', 'w', 'cl', 'pr', 'tier', 'co', 'us', 'sig', 'q', 'sort']

const SEP = '|'

export const listOf = (s: string | undefined): string[] => (s ? s.split(SEP) : [])

export const joinList = (xs: readonly string[]): string => xs.join(SEP)

const pageOf = (p: unknown): string | null => (/^[1-9]\d*$/.test(String(p ?? '')) ? String(p) : null)

const OLD_PILL: Readonly<Record<string, string>> = { soon: 'due-soon', done: 'delivered', paused: 'waiting', canceled: 'all' }

const str = (x: unknown): string | undefined => (typeof x === 'string' && x !== 'all' && x !== '' ? x : undefined)

const piped = (x: unknown): string | undefined => {
  const v = str(x)
  return v && !v.includes(SEP) ? v.split(',').join(SEP) : v
}

function fromOld(s: Record<string, unknown>): Record<string, unknown> {
  const pill = str(s.pill)
  const dw = str(s.dw)
  const w = str(s.w) ?? str(s.own) ?? str(s.staff)
  return {
    ...s,
    ...(pill && OLD_PILL[pill] ? { pill: OLD_PILL[pill] } : {}),
    ...(dw === 'soon' ? { dw: undefined, ...(pill ? {} : { pill: 'due-soon' }) } : {}),
    ...(w ? { w } : {}),
    ...Object.fromEntries(['stage', 'cl', 'pr'].flatMap((k) => (str(s[k]) ? [[k, piped(s[k])]] : []))),
    ...(dw && dw !== 'soon' ? { dw: piped(dw) } : {}),
  }
}

export const ordersSearch = (raw: Record<string, unknown>): OrdersView => {
  const p = pageOf(raw.p)
  const given = fromOld(raw)
  return { ...Object.fromEntries(KEYS.filter((k) => typeof given[k] === 'string' && (given[k] !== 'all' || k === 'pill')).map((k) => [k, given[k]])), ...(p ? { p } : {}) }
}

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
