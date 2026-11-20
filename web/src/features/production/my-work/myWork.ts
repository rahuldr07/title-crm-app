import type { Order } from '@/data/types'
import { dueMeta } from '@/domain/orders/orderState'
import { orderAsEdited } from '@/domain/orders/orders'
import { seedReturned } from '@/domain/orders/returned'
import { etWall, istText } from '@/domain/orders/orders.map'
import { now, wallNow } from '@/shared/lib/clock'
import { SOON_HOURS } from '@/shared/lib/due'
import { fmtDT, toIst } from '@/shared/lib/format'

export interface NextRow {
  id: string
  address: string
  meta: string
  due: Date
  left: string
  order: Order
}

export interface ForYouRow {
  id: string
  title: string
  detail: string
  to?: { label: string; go: () => void }
}

export interface DueWords {
  wall: Date
  left: string
  late: boolean
  paused: boolean
  soon: boolean
  et: string
  ist: string
}

const SOON_MS = SOON_HOURS * 3600000

export function dueWords(o: Order): DueWords {
  const iso = o.srv?.dueIso
  const instant = iso ? new Date(iso) : o.due
  const ref = iso ? wallNow() : now()
  const wall = iso ? etWall(iso) : o.due
  const { rel, late } = dueMeta(instant, undefined, undefined, ref)
  const paused = !!o.srv?.pausedIso
  return {
    wall,
    left: paused ? 'clock stopped' : rel,
    late: !!late,
    paused,
    soon: !paused && instant.getTime() - ref.getTime() <= SOON_MS,
    et: fmtDT(wall),
    ist: iso ? istText(iso) : fmtDT(toIst(wall)),
  }
}

const place = (o: Order): string => [o.co, o.st].filter(Boolean).join(', ')

export const addressOf = (o: Order): string => o.prop || o.id

export const metaOf = (o: Order, product = false): string => [o.prop ? o.id : 'No address on file', place(o), o.cl, product ? o.pr : ''].filter(Boolean).join(' · ')

export const isReturned = (o: Order): boolean => (o.srv ? o.srv.sentBack : !!seedReturned(orderAsEdited(o)))

export const nextRow = (o: Order): NextRow => ({
  id: o.id,
  address: addressOf(o),
  meta: metaOf(o),
  due: dueWords(o).wall,
  left: dueWords(o).left,
  order: o,
})

export function nowAndNext<T>(queue: readonly T[], working: (x: T) => boolean): { now: T | undefined; started: boolean; rest: T[] } {
  const worked = queue.find(working)
  const current = worked ?? queue[0]
  return { now: current, started: !!worked, rest: queue.filter((x) => x !== current) }
}

export const targetLine = (done: number, target: number | null): string =>
  !target ? 'No daily target is set.' : done >= target ? 'Target reached. Anything more today is extra.' : `${target - done} more to reach today’s target.`

const dueLine = (o: Order): string => {
  const d = dueWords(o)
  return d.paused ? `${o.id} has its clock stopped` : d.late ? `${o.id} is ${d.left}` : `${o.id} is due ${d.left}`
}

export const nextLine = (next: Order | undefined): string => (next ? `Next: ${dueLine(next)}.` : 'Nothing else is waiting for you today.')

export const dueSoonRows = (next: Order | undefined): ForYouRow[] =>
  next && dueWords(next).soon ? [{ id: `due-${next.id}`, title: dueLine(next), detail: 'Take it next to stay on time.' }] : []

let passing = false

export const passFocus = (on: boolean): void => {
  passing = on
}

export const takeFocus = (): boolean => {
  const was = passing
  passing = false
  return was
}
