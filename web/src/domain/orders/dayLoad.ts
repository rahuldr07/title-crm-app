import { useMemo } from 'react'
import { ASSIGN_STAGES } from '@/data/org'
import type { Person } from '@/data/types'
import { DOC_REQ, curIdx, curStageOf } from '@/domain/assignment/sla'
import { iso } from '@/shared/lib/format'
import { now } from '@/shared/lib/clock'
import { targetRuleOn } from '@/domain/assignment/rules'
import { allOrders, useOrders, type EditedOrder } from './orders'
import { useOrderBook } from './orderBook'
import { useServerCapacity } from '@/domain/assignment/useAssignmentServer'
import type { WireCapacityRow } from '@/domain/assignment/assignment.api'
import { receivedOn } from './received'
import { seedReturned } from './returned'

export interface DayItem {
  o: EditedOrder
  stage: string
  fin: boolean
  hr: number
}

export interface DayLoad {
  cap: number
  carried: number
  given: number
  done: number
  onDesk: number
  pct: number
  load: number
  room: number
  items: DayItem[]
  stages: Record<string, { done: number; pend: number }>
}

type Loaded = Pick<Person, 'id' | 'cap' | 'open'>

export const stillToDo = (l: Pick<DayLoad, 'onDesk' | 'carried'> | undefined): number => (l ? l.onDesk + l.carried : 0)

export const heldStages = (
  person: Pick<Person, 'id'>,
  orders: readonly EditedOrder[],
  server: boolean,
  today: string,
): DayItem[] =>
  (server ? receivedOn(orders, 'all') : receivedOn(orders, today)).flatMap((o) => {
    if (o.stt === 'canc') return []
    const at = curIdx(o)
    const held = ASSIGN_STAGES.flatMap((stage, i) =>
      o.a[stage] === person.id && (!server || i >= at || iso(o.recv) === today)
        ? [{ o, stage, fin: i < at, hr: o.recv.getHours() }]
        : [],
    )
    return o.stt === 'docreq' && o.a[DOC_REQ] === person.id ? [...held, { o, stage: DOC_REQ, fin: false, hr: o.recv.getHours() }] : held
  })

export function dayLoadOf(person: Loaded, orders: readonly EditedOrder[] = allOrders()): DayLoad {
  const items = heldStages(person, orders, false, iso(now()))
  const stages: DayLoad['stages'] = {}
  for (const i of items) {
    const cell = (stages[i.stage] ??= { done: 0, pend: 0 })
    if (i.fin) cell.done++
    else cell.pend++
  }
  const done = items.filter((i) => i.fin).length
  const given = items.length
  const carried = person.open
  const load = carried + given
  return {
    cap: person.cap,
    carried,
    given,
    done,
    onDesk: given - done,
    pct: given ? Math.round((done / given) * 100) : 0,
    load,
    room: Math.max(0, person.cap - load),
    items,
    stages,
  }
}

export interface TargetState {
  done: number
  target: number
  atTarget: boolean
}

export function targetState(person: Loaded, orders: readonly EditedOrder[] = allOrders()): TargetState {
  const { load, cap } = dayLoadOf(person, orders)
  return { done: load, target: cap, atTarget: targetRuleOn() && load >= cap }
}

export const loadFromServer = (row: WireCapacityRow | undefined, cap: number, items: DayItem[] = []): DayLoad => {
  const done = items.filter((i) => i.fin).length
  return {
    cap: row?.target ?? cap,
    carried: 0,
    given: items.length || (row?.load ?? 0),
    done,
    onDesk: items.length ? items.length - done : (row?.load ?? 0),
    pct: items.length ? Math.round((done / items.length) * 100) : 0,
    load: row?.load ?? 0,
    room: row?.room ?? 0,
    items,
    stages: {},
  }
}

export function useDayLoad(person: Loaded | undefined): DayLoad {
  const orders = useOrders()
  const server = useOrderBook().server
  const row = useServerCapacity().data?.people.find((r) => r.staff_member_id === person?.id)
  return server ? loadFromServer(row, person?.cap ?? 0) : dayLoadOf(person ?? { id: '', cap: 0, open: 0 }, orders)
}

function queueOf(person: Pick<Person, 'id'>, orders: readonly EditedOrder[], today: string): DayItem[] {
  const day = heldStages(person, orders, false, today)
  const returned = orders.flatMap((o) => {
    const stage = curStageOf(o)
    return stage && o.a[stage] === person.id && !day.some((i) => i.o.id === o.id && i.stage === stage) && seedReturned(o) ? [{ o, stage, fin: false, hr: o.recv.getHours() }] : []
  })
  return [...day, ...returned]
}

export const useQueue = (person: Pick<Person, 'id'>): DayItem[] => queueOf(person, useOrders(), iso(now()))

export const inArrivalOrder = (items: readonly DayItem[]): DayItem[] =>
  [...items].sort((a, b) => iso(a.o.recv).localeCompare(iso(b.o.recv)) || a.hr - b.hr)

export function nextInQueue(queue: readonly DayItem[], orderId: string): EditedOrder | null {
  const line = inArrivalOrder(queue)
  const waiting = (i: DayItem) => !i.fin && i.o.id !== orderId
  const after = line.slice(line.findLastIndex((i) => i.o.id === orderId) + 1)
  return (after.find(waiting) ?? line.find(waiting))?.o ?? null
}

const dayLoadsOf = (people: readonly Loaded[], orders: readonly EditedOrder[] = allOrders()): Record<string, DayLoad> =>
  Object.fromEntries(people.map((p) => [p.id, dayLoadOf(p, orders)]))

export function useDayLoads(people: readonly Loaded[]): Record<string, DayLoad> {
  const orders = useOrders()
  const server = useOrderBook().server
  const capacity = useServerCapacity().data
  return useMemo(
    () => (server ? Object.fromEntries(people.map((p) => [p.id, loadFromServer(capacity?.people.find((r) => r.staff_member_id === p.id), p.cap)])) : dayLoadsOf(people, orders)),
    [people, orders, server, capacity],
  )
}

export const loadOf = (loads: Readonly<Record<string, DayLoad>>, id: string): number => loads[id]?.load ?? 0

export const teamLoad = (loads: Readonly<Record<string, DayLoad>>, team: readonly Pick<Person, 'id'>[]): number =>
  team.reduce((a, s) => a + loadOf(loads, s.id), 0)
