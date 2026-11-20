import { ORDERS } from '@/data/production'
import { SEED_DOCS, type OrderDoc } from '@/data/documents'
import { countyName } from '@/domain/counties/counties'
import { currentPrices, priceFor } from '@/domain/clients/clientPrices'
import { companyStore } from '@/domain/company/companyStore'
import { DOC_REQ, arrivalHours, curIdx, slaHours } from '@/domain/assignment/sla'
import { isOpen } from './orderState'
import { arrivalById, board, previewAssign, type Exception, type RunResult } from '@/domain/assignment/engine'
import { arrivalAsOrder } from '@/domain/assignment/workload'
import type { Arrival } from '@/domain/assignment/day'
import { now } from '@/shared/lib/clock'
import { iso, midnight } from '@/shared/lib/format'
import { ASSIGN_STAGES } from '@/data/org'
import { useStore } from '@/shared/lib/store'
import { persistedStore } from '@/shared/lib/persisted'
import { can, refusal, type Actor } from '@/domain/auth/permissions'
import { currentOrderBook, findServerOrder, useOrderBook } from './orderBook'
import { QC_SCALE } from '@/domain/quality/quality'
import type { Assignments, Order, OrderStatus, Person } from '@/data/types'

interface OrderCost {
  id: string
  what: string
  amt: number
  by: string
  at: Date
}

interface OrderNote {
  id: string
  at: Date
  by: string
  text: string
  defect?: boolean
}


export interface OrderEdits {
  pr?: string
  stt?: OrderStatus
  bw?: string
  ef?: string
  oe?: string
  pi?: string
  la?: string
  ad?: string
  nr?: string
  vs?: string
  ld?: string
}

export interface OrderEvent {
  at: Date
  by: string
  what: string
  detail: string
  stage?: string
}

const QC_FIELDS = ['acc', 'comp', 'fmt'] as const

export interface StageRating {
  who: string
  scores: Partial<Record<(typeof QC_FIELDS)[number], number>>
  comment: string
}

export interface StoredRating extends StageRating {
  by: string
  at: Date
}

interface Working {
  edits: OrderEdits
  docs?: OrderDoc[]
  assign?: Assignments
  costs: OrderCost[]
  notes: OrderNote[]
  ratings?: Record<string, StoredRating>
  events: OrderEvent[]
  sentAt?: Date
  was?: OrderStatus | undefined
}

const EMPTY: Working = { edits: {}, costs: [], notes: [], events: [] }

export function logged(w: Working, event: Omit<OrderEvent, 'at'>, collapse = false): OrderEvent[] {
  const last = w.events[w.events.length - 1]
  const next = { ...event, at: now() }
  if (collapse && last && last.what === event.what && last.by === event.by) {
    return [...w.events.slice(0, -1), next]
  }
  return [...w.events, next]
}

const store = persistedStore<Record<string, Working>>('orders.working', {})

const created = persistedStore<Order[]>('orders.created', [])

const intakeHeld = persistedStore<Exception[]>('orders.held', [])

export const useOrderState = (): Record<string, Working> => useStore(store)

export const workingOn = (id: string): Working => store.get()[id] ?? EMPTY

export const orderStates = (): Readonly<Record<string, Working>> => store.get()

export const change = (id: string, fn: (w: Working) => Working) => {
  if (orderById(id)?.srv) return
  store.update((state) => ({ ...state, [id]: fn(state[id] ?? EMPTY) }))
}


export type { OrderDoc }

export const docsOf = (id: string): OrderDoc[] => store.get()[id]?.docs ?? SEED_DOCS

export type OrderActor = Pick<Person, 'id' | 'r' | 'n'>

export type EditedOrder = Order & OrderEdits & { was?: OrderStatus }

export function orderById(id: string): Order | undefined {
  const held = currentOrderBook()
  if (held.server) return findServerOrder(held, id)
  const known = created.get().find((o) => o.id === id) ?? ORDERS.find((o) => o.id === id)
  if (known) return known
  const arrival = arrivalById(id)
  return arrival ? arrivalAsOrder(arrival, arrivalHours(arrival)) : undefined
}

export function nextOrderId(): string {
  const top = Math.max(0, ...allOrders().map((o) => Number(o.id.split('-')[0]) || 0))
  return `${top + 1}-1`
}

export const asArrival = (o: Pick<Order, 'id' | 'recv' | 'pr' | 'st' | 'cl' | 'co'>): Arrival => ({
  id: o.id,
  hr: o.recv.getHours(),
  date: midnight(o.recv),
  dk: iso(o.recv),
  today: iso(o.recv) === iso(now()),
  recv: o.recv,
  pr: o.pr,
  st: o.st,
  cl: o.cl,
  co: o.co,
})

export function pipelineLoad(): Record<string, number> {
  const load = { ...board().run.load }
  for (const o of created.get()) {
    const a = orderAsEdited(o).a
    for (const s of ASSIGN_STAGES) {
      const who = a[s]
      if (who) load[who] = (load[who] ?? 0) + 1
    }
  }
  return load
}

export function addOrder(actor: OrderActor, order: Order): string | null {
  const refused = refusal(actor, 'all', 'Taking in a new order')
  if (refused) return refused
  const arrival = asArrival(order)
  const slots = previewAssign({ pr: order.pr, st: order.st, cl: order.cl, co: order.co || null }, pipelineLoad())
  const a: Assignments = { ...order.a }
  const held: Exception[] = []
  for (const stage of ASSIGN_STAGES) {
    const slot = slots[stage]
    if (a[stage] || !slot) continue
    if (slot.who !== undefined) a[stage] = slot.who
    else held.push({ o: arrival, stage, dk: arrival.dk, today: arrival.today, why: slot.why, t: slot.t, trace: slot.trace })
  }
  created.update((list) => [{ ...order, a }, ...list])
  intakeHeld.update((list) => [...held, ...list])
  return null
}

const SEEDED = new Set(ORDERS.map((o) => o.id))

export const cameThroughIntake = (o: Pick<Order, 'id'>): boolean => !SEEDED.has(o.id)

const sameInputs = (a: readonly unknown[], b: readonly unknown[]): boolean => a.length === b.length && a.every((x, i) => x === b[i])

let ordersMemo: { inputs: unknown[]; orders: EditedOrder[] } | null = null

export function allOrders(): EditedOrder[] {
  const held = currentOrderBook()
  const inputs = held.server ? [held] : [held, created.get(), store.get(), board(), companyStore.get(), currentPrices()]
  if (ordersMemo && sameInputs(ordersMemo.inputs, inputs)) return ordersMemo.orders
  const orders = held.server ? held.held.map((o) => orderAsEdited(o)) : seedOrders()
  ordersMemo = { inputs, orders }
  return orders
}

function seedOrders(): EditedOrder[] {
  const seeded = new Set(ORDERS.map((o) => o.id))
  const run = board()
    .run.orders.filter((a) => !seeded.has(a.id))
    .map((a) => arrivalAsOrder(a, arrivalHours(a)))
  return [...created.get(), ...ORDERS, ...run].map((o) => orderAsEdited(o))
}

export const mayOpenOrder = (viewer: Actor, o: Pick<Order, 'a' | 'srv'>): boolean =>
  !!o.srv || can(viewer, 'all') || Object.values(o.a).includes(viewer.id)

export const ordersFor = <T extends Pick<Order, 'a' | 'srv'>>(viewer: Actor, orders: readonly T[]): T[] =>
  orders.filter((o) => mayOpenOrder(viewer, o))

export const maySeeOrder = (viewer: Actor, o: Pick<Order, 'a' | 'srv'>): boolean => mayOpenOrder(viewer, o) || can(viewer, 'orders.read_all')

export const ordersSeenBy = <T extends Pick<Order, 'a' | 'srv'>>(viewer: Actor, orders: readonly T[]): T[] =>
  orders.filter((o) => maySeeOrder(viewer, o))

export const canAct = (o: Pick<Order, 'a' | 'srv'>, viewer: Actor): boolean => {
  const sv = o.srv?.viewer
  if (o.srv) return !sv || sv.mayNote || sv.mayStart || sv.mayAddCharge || sv.targets.length > 0
  return can(viewer, 'all') || Object.values(o.a).includes(viewer.id)
}

export const orderLabel = (o: Pick<Order, 'id' | 'pr' | 'prop'>): string => [o.id, o.pr, o.prop].filter(Boolean).join(' — ')

export const assigneeOn = (id: string, stage: string): string | undefined => {
  const o = orderById(id)
  return (o && orderAsEdited(o).a[stage]) || undefined
}

const stillOpen = (e: Exception): boolean => !assigneeOn(e.o.id, e.stage)

export const waitingOn = (o: EditedOrder): string[] =>
  isOpen(o) && !o.srv ? [...(o.stt === 'docreq' ? [DOC_REQ] : []), ...ASSIGN_STAGES.slice(Math.max(0, curIdx(o)))].filter((s) => !o.a[s]) : []

let exceptionsMemo: { inputs: unknown[]; exc: Exception[] } | null = null

export function openExceptions(): Exception[] {
  const orders = allOrders()
  const inputs = [orders, intakeHeld.get(), board()]
  if (exceptionsMemo && sameInputs(exceptionsMemo.inputs, inputs)) return exceptionsMemo.exc
  const exc = exceptionsFrom(orders)
  exceptionsMemo = { inputs, exc }
  return exc
}

function exceptionsFrom(orders: readonly EditedOrder[]): Exception[] {
  const known = new Map([...intakeHeld.get(), ...board().run.exc].map((e) => [`${e.o.id} ${e.stage}`, e]))
  return orders.flatMap((o) =>
    waitingOn(o).map((stage): Exception => {
      const a = asArrival(o)
      return known.get(`${o.id} ${stage}`) ?? { o: a, stage, dk: a.dk, today: a.today, why: 'unplaced', t: 'Nobody has been given this stage yet.', trace: [] }
    }),
  )
}

export function pipelineToday(): { orders: Arrival[]; placed: number; open: number } {
  const orders = [...board().run.today, ...created.get().map(asArrival).filter((o) => o.today)]
  const ids = new Set(orders.map((o) => o.id))
  const exc = openExceptions()
  return { orders, placed: orders.length * ASSIGN_STAGES.length - exc.filter((e) => ids.has(e.o.id) && e.stage !== DOC_REQ).length, open: exc.length }
}

export function placementOf(run: RunResult): { placed: number; open: number } {
  const held = run.exc.filter((e) => e.today)
  const open = held.filter(stillOpen).length
  return { placed: run.assigns.filter((a) => a.today).length + held.length - open, open }
}

export function useOrders(): EditedOrder[] {
  useOrderBook()
  useStore(created)
  useStore(intakeHeld)
  useStore(store)
  return allOrders()
}

export function orderAsEdited(base: Order, w: Working = workingOn(base.id)): EditedOrder {
  if (base.srv) return { ...base }
  const merged: EditedOrder = { ...base, ...w.edits, a: w.assign ?? base.a }
  if (w.edits.pr && w.edits.pr !== base.pr) {
    merged.fee = priceFor(base.cl, w.edits.pr)
    merged.due = new Date(base.recv.getTime() + slaHours(merged) * 36e5)
  }
  if (w.edits.stt) merged.done = w.edits.stt === 'sent'
  if (w.sentAt) merged.sentAt = w.sentAt
  if (w.was) merged.was = w.was
  return merged
}

export interface OrderParties {
  borrower: string
  effective: string
  priorEffective: string
  parcel: string
  loanAmount: string
  address: string
  namesRun: string
  vesting: string
  legal: string
}

export function addressOf(o: Pick<Order, 'prop' | 'co' | 'st'>): string {
  const county = o.co.trim()
  return [o.prop.trim(), county ? countyName(county, o.st) : '', o.st.trim()].filter(Boolean).join(', ')
}

export function partiesOf(o: Order, w: Working = workingOn(o.id)): OrderParties {
  const e = w.edits
  return {
    borrower: e.bw ?? o.buyer ?? '',
    effective: e.ef ?? o.eff ?? '',
    priorEffective: e.oe ?? '',
    parcel: e.pi ?? o.parcel ?? '',
    loanAmount: e.la ?? '',
    address: e.ad ?? addressOf(o),
    namesRun: e.nr ?? '',
    vesting: e.vs ?? '',
    legal: e.ld ?? '',
  }
}

const ON_SCALE = new Set(QC_SCALE.map(([score]) => score))

export const ratingComplete = (r: StageRating | undefined): boolean =>
  !!r && QC_FIELDS.every((f) => ON_SCALE.has(r.scores[f] ?? 0))

export const ratingAverage = (r: StageRating): number =>
  QC_FIELDS.reduce((a, f) => a + (r.scores[f] ?? 0), 0) / QC_FIELDS.length

export const ratingsOf = (id: string): Record<string, StoredRating> => workingOn(id).ratings ?? {}
