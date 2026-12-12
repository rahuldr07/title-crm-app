import type { Order } from '@/data/types'
import { inUrgency, type Unplaced } from '@/domain/orders/unplaced'
import { curStageOf, isHeld } from '@/domain/assignment/sla'
import { ownerOf } from '@/domain/orders/ordersFilter'
import { deliveryOf, dueMeta, isOpen, orderState } from '@/domain/orders/orderState'
import { personById } from '@/domain/people/roster'
import { deptLoad, deptRoom, loadText, type LoadRow } from '@/domain/assignment/loadRows'
import { fmtDT, fmtTime, iso, spanText, TZ } from '@/shared/lib/format'

export interface Need {
  key: 'late' | 'nobody' | 'waiting' | 'look'
  n: number
  title: string
  detail: string
  go: string
  to: { to: string; search?: Record<string, string> }
}

export function needsOf(input: {
  late: number
  oldestLate?: string | undefined
  nobody: number
  firstCheckpoint?: string | undefined
  approvals: number
  look: number
  mayPlace: boolean
  mayDecide: boolean
  reference?: boolean
}): Need[] {
  const { late, nobody, approvals, look } = input
  if (input.reference === false) {
    const main: Need[] = [
      { key: 'late', n: late, title: `${late === 1 ? 'order is' : 'orders are'} past due`, detail: input.oldestLate ?? '', go: 'See them in Orders', to: { to: '/orders', search: { pill: 'late' } } },
      {
        key: 'nobody',
        n: input.mayPlace ? nobody : 0,
        title: nobody === 1 ? 'order can start with nobody on it' : 'orders can start with nobody on them',
        detail: input.firstCheckpoint ?? '',
        go: 'Give them out',
        to: { to: '/team', search: { tab: 'place' } },
      },
      {
        key: 'waiting',
        n: input.mayDecide ? approvals : 0,
        title: `${approvals === 1 ? 'request is' : 'requests are'} waiting for your answer`,
        detail: '',
        go: 'Open Approvals',
        to: { to: '/approvals' },
      },
      { key: 'look', n: look, title: `${look === 1 ? 'person needs' : 'people need'} a look`, detail: '', go: 'Open Team', to: { to: '/team', search: { view: 'look' } } },
    ]
    return main.filter((r) => r.n > 0)
  }
  const rows: Need[] = [
    { key: 'late', n: late, title: late === 1 ? 'Order is past due' : 'Orders are past due', detail: input.oldestLate ?? '', go: 'View orders', to: { to: '/orders', search: { pill: 'late' } } },
    {
      key: 'nobody',
      n: input.mayPlace ? nobody : 0,
      title: nobody === 1 ? 'Order ready to be assigned' : 'Orders ready to be assigned',
      detail: input.firstCheckpoint ?? '',
      go: 'Assign now',
      to: { to: '/team', search: { tab: 'place' } },
    },
    {
      key: 'waiting',
      n: input.mayDecide ? approvals : 0,
      title: approvals === 1 ? 'Request awaiting approval' : 'Requests awaiting approval',
      detail: '',
      go: 'Open approvals',
      to: { to: '/approvals' },
    },
    { key: 'look', n: look, title: look === 1 ? 'Staff member needs attention' : 'Staff members need attention', detail: '', go: 'Open team', to: { to: '/team', search: { view: 'look' } } },
  ]
  return rows.filter((r) => r.n > 0)
}

export function oldestLate(orders: readonly Order[], stageName: (k: string) => string, reference = true): string | undefined {
  const [o] = orders.filter((x) => orderState(x) === 'late').sort((a, b) => +a.due - +b.due)
  if (!o) return undefined
  const stage = curStageOf(o)
  const who = o.srv?.holder?.name ?? personById(ownerOf(o))?.n
  const late = dueMeta(o.due).late
  if (!reference) return `The oldest is ${o.id}${late ? `, ${late} late` : ''}${stage ? `, in ${stageName(stage)} ${who ? `with ${who}` : 'with nobody on it'}` : ''}.`
  return [`Oldest: ${o.id}`, late ? `${late} late` : '', stage ? stageName(stage) : '', stage ? (who ?? 'unassigned') : ''].filter(Boolean).join(' · ')
}

export function worstUnplaced(rows: readonly Unplaced[], ref: Date, stageName: (k: string) => string): string | undefined {
  const [worst] = inUrgency(rows.filter((r) => r.startNow))
  if (!worst?.by) return undefined
  const gap = spanText(Math.abs(+worst.by - +ref))
  const urgent = rows.filter((r) => r.urgent).length
  const head = urgent ? `${urgent} cannot wait. ` : ''
  return worst.behind
    ? `${head}The worst is ${worst.id}: ${stageName(worst.first.stage)} should have been done ${gap} ago.`
    : `${head}The first is ${worst.id}: ${stageName(worst.first.stage)} must be done by ${iso(worst.by) === iso(ref) ? fmtTime(worst.by) : fmtDT(worst.by)} ${TZ}, in ${gap}.`
}

export const sentOn = (orders: readonly Order[], day: string): Order[] =>
  orders.filter((o) => {
    const sent = deliveryOf(o)
    return !!sent && iso(sent) === day
  })

export const insidePromise = (orders: readonly Order[]): number =>
  orders.filter((o) => {
    const sent = deliveryOf(o)
    return !!sent && +sent <= +o.due
  }).length

const waiting = (o: Order): boolean => isOpen(o) && isHeld(o.stt)

export function waitingNote(n: number, orders: readonly Order[], name: (code: string) => string): string {
  if (!n) return 'Nothing is waiting on someone else.'
  const by = new Map<string, number>()
  for (const o of orders) if (waiting(o)) by.set(o.stt, (by.get(o.stt) ?? 0) + 1)
  const summary = [...by].sort((a, b) => b[1] - a[1]).map(([code, count]) => `${name(code)} ${count}`).join(' · ')
  return `${n} ${n === 1 ? 'is' : 'are'} waiting on someone else.${summary ? ` ${summary}` : ''}`
}

export const waitingCount = (orders: readonly Order[]): number => orders.filter(waiting).length

const roomText = (d: { load: number; target: number; inn: number }): string =>
  !d.inn ? 'Nobody available' : d.target <= 0 ? 'No target set' : d.target > d.load ? `${d.target - d.load} more task${d.target - d.load === 1 ? '' : 's'}` : 'Full'

export const deptLines = (rows: readonly LoadRow[], reference = true): { dept: string; room: string; sub: string; avail: string; given: string }[] =>
  deptLoad(rows).map((d) => ({ dept: d.dept, room: reference ? roomText(d) : deptRoom(d), avail: `${d.inn} of ${d.all}`, given: loadText(d.load, d.target), sub: `${d.inn} of ${d.all} available · ${loadText(d.load, d.target)} stages given out` }))
