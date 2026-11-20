import type { Order } from '@/data/types'
import { ASSIGN_STAGES } from '@/data/org'
import { istDay } from '@/shared/lib/ist'
import { DOC_REQ, curIdx, curStageOf, isHeld } from '@/domain/assignment/sla'
import { isOpen, orderState } from './orderState'

export type OrderViewer = { id: string; lead: boolean; qc: boolean }

type PillKey = 'mine-now' | 'to-check' | 'my-waiting' | 'waiting' | 'coming' | 'finished' | 'open' | 'late' | 'due-soon' | 'nobody' | 'delivered'

interface OrderPill {
  key: PillKey
  label: string
}

export type Facet = 'stage' | 'due' | 'with' | 'client' | 'product' | 'tier' | 'county' | 'state' | 'signal'

export type Filters = { [K in Facet]?: readonly string[] } & { query?: string }

export type Signals = (o: Order) => readonly string[]

const LABEL: Record<PillKey, string> = {
  'mine-now': 'Mine now',
  'to-check': 'To check',
  'my-waiting': 'Waiting',
  waiting: 'Waiting',
  coming: 'Coming to me',
  finished: 'Finished',
  open: 'Open',
  late: 'Late',
  'due-soon': 'Due soon',
  nobody: 'Nobody on it',
  delivered: 'Delivered',
}

export const DUE_OPTIONS = [
  ['late', 'Late'],
  ['today', 'Due today'],
  ['later', 'Later'],
  ['paused', 'Clock paused'],
] as const

export const FACETS: readonly Facet[] = ['stage', 'due', 'with', 'client', 'product', 'tier', 'county', 'state', 'signal']

export const orderViewer = (p: { id: string; dep?: readonly string[] }, lead: boolean): OrderViewer => ({
  id: p.id,
  lead,
  qc: !lead && !!p.dep?.some((d) => d.endsWith('QC')),
})

export const PILL_KEYS = Object.keys(LABEL) as PillKey[]

export function pillsFor(v: OrderViewer, every = v.lead): OrderPill[] {
  const keys: PillKey[] = every ? ['open', 'late', 'due-soon', 'waiting', 'nobody', 'delivered'] : [v.qc ? 'to-check' : 'mine-now', 'my-waiting', 'coming', 'finished']
  return keys.map((key) => ({ key, label: LABEL[key] }))
}

export const countyKey = (o: Pick<Order, 'co' | 'st'>): string => (o.co ? `${o.co}, ${o.st}` : '')

const RTS = ASSIGN_STAGES.indexOf('RTS')

export const stageAt = (o: Order): number => (o.stt === 'upload' ? RTS : curIdx(o))

const stageNow = (o: Order): string | null => (o.stt === 'upload' ? 'RTS' : curStageOf(o))

export const ownerOf = (o: Order): string | undefined => {
  const stage = stageNow(o)
  return stage ? (o.a[stage] ?? undefined) : undefined
}

export const searchText = (o: Order): string => `${o.id} ${o.prop} ${o.cl} ${o.ref ?? ''}`

export const matchesQuery = (o: Order, query: string): boolean => searchText(o).toLowerCase().includes(query.trim().toLowerCase())

const held = (o: Order): boolean => isOpen(o) && isHeld(o.stt)

export const waitHolderOf = (o: Pick<Order, 'stt' | 'a'>): string | undefined => (o.stt === 'docreq' ? (o.a[DOC_REQ] ?? undefined) : undefined)

export const isMineNow = (o: Order, id: string): boolean => isOpen(o) && (held(o) ? waitHolderOf(o) === id : ownerOf(o) === id)

export interface QueueItem<T extends Order = Order> {
  o: T
  stage: string
  waits: boolean
}

export function myQueue<T extends Order>(rows: readonly T[], id: string): QueueItem<T>[] {
  const items = rows.filter((o) => isMineNow(o, id)).map((o) => ({ o, stage: held(o) ? DOC_REQ : (stageNow(o) ?? ''), waits: held(o) }))
  return [...items.filter((i) => !i.waits), ...items.filter((i) => i.waits)]
}

const myStages = (o: Order, id: string): number[] => ASSIGN_STAGES.flatMap((s, i) => (o.a[s] === id ? [i] : []))

const nobodyOn = (o: Order): boolean => isOpen(o) && !held(o) && !!stageNow(o) && !ownerOf(o)

export function matchesPill(o: Order, pill: string, v: OrderViewer, now: Date): boolean {
  const state = orderState(o, now)
  const mine = myStages(o, v.id)
  switch (pill) {
    case 'mine-now':
      return isMineNow(o, v.id)
    case 'to-check':
      return isMineNow(o, v.id) && (held(o) || !!stageNow(o)?.endsWith('QC'))
    case 'my-waiting':
      return held(o) && ownerOf(o) === v.id && waitHolderOf(o) !== v.id
    case 'waiting':
      return held(o)
    case 'coming':
      return isOpen(o) && !held(o) && ownerOf(o) !== v.id && mine.some((i) => i > stageAt(o))
    case 'finished':
      return o.stt !== 'canc' && mine.length > 0 && mine.every((i) => i < stageAt(o))
    case 'open':
      return isOpen(o)
    case 'late':
      return state === 'late'
    case 'due-soon':
      return state === 'soon'
    case 'nobody':
      return nobodyOn(o)
    case 'delivered':
      return state === 'done'
    case 'all':
      return true
    default:
      return false
  }
}

function dueOf(o: Order, now: Date): string | null {
  const state = orderState(o, now)
  if (state === 'late' || state === 'paused') return state
  if (state === 'done' || state === 'canceled') return null
  return istDay(o.srv ? new Date(o.srv.dueIso) : o.due) <= istDay(now) ? 'today' : 'later'
}

function withOf(o: Order, v: OrderViewer): string[] {
  if (nobodyOn(o)) return ['nobody']
  const holder = isOpen(o) ? ownerOf(o) : undefined
  return holder ? (holder === v.id ? ['me', holder] : [holder]) : []
}

function valuesOf(o: Order, facet: Facet, v: OrderViewer, now: Date, signals?: Signals): readonly string[] {
  switch (facet) {
    case 'stage':
      return [o.stt]
    case 'due': {
      const due = dueOf(o, now)
      return due ? [due] : []
    }
    case 'with':
      return withOf(o, v)
    case 'client':
      return [o.cl]
    case 'product':
      return [o.pr]
    case 'tier':
      return o.srv ? [o.srv.tier] : []
    case 'county':
      return o.co ? [countyKey(o)] : []
    case 'state':
      return o.st ? [o.st] : []
    case 'signal':
      return signals?.(o) ?? []
  }
}

export function matchesFilters(o: Order, f: Filters, v: OrderViewer, now: Date, signals?: Signals, skip?: Facet): boolean {
  if (f.query?.trim() && !matchesQuery(o, f.query)) return false
  return FACETS.every((facet) => {
    const chosen = f[facet]
    if (facet === skip || !chosen?.length) return true
    const has = valuesOf(o, facet, v, now, signals)
    return chosen.some((c) => has.includes(c))
  })
}

export function facetCounts(orders: readonly Order[], f: Filters, facet: Facet, v: OrderViewer, now: Date, signals?: Signals): Record<string, number> {
  const counts: Record<string, number> = {}
  for (const o of orders) {
    if (!matchesFilters(o, f, v, now, signals, facet)) continue
    for (const value of valuesOf(o, facet, v, now, signals)) counts[value] = (counts[value] ?? 0) + 1
  }
  return counts
}

export const filtersSet = (f: Filters): number => FACETS.reduce((n, facet) => n + (f[facet]?.length ?? 0), 0)
