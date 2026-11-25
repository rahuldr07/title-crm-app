import type { Order, Person } from '@/data/types'
import { statusKey } from '@/domain/clients/clients.map'
import { statusName } from '@/domain/company/statuses'
import { ownerOf } from '@/domain/orders/mine'
import { allOrders, ordersSeenBy } from '@/domain/orders/orders'
import { dueOf, matchesFilters, orderViewer, type Filters } from '@/domain/orders/ordersFilter'
import { isOpen } from '@/domain/orders/orderState'
import { personById } from '@/domain/people/roster'
import { iso } from '@/shared/lib/format'
import { istDay } from '@/shared/lib/ist'
import { pillsOf, shownWhy, type OrderFound } from './search'
import { orderStrength, holdsOrder, searchWords, whyOf } from './seedMatch'
import { receivedOn, type Reading } from './searchWords'

const DAY = 864e5
const YEAR = 365 * DAY

export interface OrderRow {
  item: OrderFound
  texts: string[]
}

function facetsOf(r: Reading): Filters {
  const f = r.filters
  return {
    ...(f.rush ? { tier: ['rush'] } : {}),
    ...(f.due === 'late' || f.due === 'today' ? { due: [f.due] } : {}),
    ...(f.with ? { with: [f.with] } : {}),
    ...(f.stage ? { stage: f.stage.map(statusKey) } : {}),
  }
}

const first = (id: string | undefined): string => personById(id)?.n.split(' ')[0] ?? ''

function rowOf(o: Order, r: Reading, at: Date, ws: readonly string[], fuzzy: boolean, strength: number): OrderRow {
  const key = `/orders/${o.id}`
  const why = whyOf(o, strength, ws, r.rest, fuzzy)
  return {
    item: {
      key,
      number: o.id,
      title: [o.id, o.prop].filter(Boolean).join(' · '),
      sub: [o.cl, statusName(o.stt), isOpen(o) ? first(ownerOf(o)) : ''].filter(Boolean).join(' · '),
      why: shownWhy(why),
      pills: pillsOf(o.tier === 'rush', !!o.done, dueOf(o, at), o.due),
      strength,
      address: key,
    },
    texts: [o.id, o.prop, o.cl, ...why.map((w) => w.value)],
  }
}

export function seedOrders(r: Reading, viewer: Person, at: Date, holder: Person | null, fuzzy: boolean): OrderRow[] {
  const f = r.filters
  const ws = searchWords(r.rest)
  if (f.holder && !holder) return []
  if (!ws.length && !(f.rush || f.due || f.received || f.with || f.holder || f.stage?.length)) return []
  const facets = facetsOf(r)
  const who = orderViewer(viewer, false)
  const received = f.received ? iso(receivedOn(f.received, at)) : null
  const tomorrow = istDay(new Date(+at + DAY))
  const mine = (o: Order): number => Number(isOpen(o) && ownerOf(o) === viewer.id)
  const recent = (o: Order): number => Number(+o.recv >= +at - YEAR)
  const rows = ordersSeenBy(viewer, allOrders())
    .filter((o) => matchesFilters(o, facets, who, at))
    .filter((o) => !holder || (isOpen(o) && ownerOf(o) === holder.id))
    .filter((o) => f.due !== 'tomorrow' || (dueOf(o, at) === 'later' && istDay(o.due) === tomorrow))
    .filter((o) => !received || istDay(o.recv) === received)
    .filter((o) => !ws.length || holdsOrder(o, ws, r.rest, fuzzy))
    .map((o) => ({ o, strength: orderStrength(o, r.rest) }))
    .sort((a, b) => b.strength - a.strength || mine(b.o) - mine(a.o) || Number(isOpen(b.o)) - Number(isOpen(a.o)) || recent(b.o) - recent(a.o) || +a.o.due - +b.o.due || (a.o.id < b.o.id ? -1 : 1))
  return rows.map(({ o, strength }) => rowOf(o, r, at, ws, fuzzy, strength))
}
