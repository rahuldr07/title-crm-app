import type { Order } from '@/data/types'
import { inUrgency, type Unplaced } from '@/domain/orders/unplaced'
import { curStageOf, isHeld } from '@/domain/assignment/sla'
import { ownerOf } from '@/domain/orders/ordersFilter'
import { deliveryOf, dueMeta, isOpen, orderState } from '@/domain/orders/orderState'
import { personById } from '@/domain/people/roster'
import { canTakeMore, deptLoad, loadText, serverLoad, type LoadRow } from '@/domain/assignment/loadRows'
import type { WireCapacity } from '@/domain/assignment/assignment.api'
import { fmtDT, fmtTime, iso, spanText, TZ } from '@/shared/lib/format'

export interface WorkLine {
  dept: string
  staff: string
  work: string
  room: string
}

export interface Need {
  key: 'late' | 'nobody' | 'give' | 'waiting' | 'look'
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
  give?: number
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
        go: 'Open Nobody on it',
        to: { to: '/team', search: { tab: 'place' } },
      },
      {
        key: 'give',
        n: input.give ?? 0,
        title: input.give === 1 ? 'order waiting to be given out' : 'orders waiting to be given out',
        detail: '',
        go: 'Open To give out',
        to: { to: '/team', search: { tab: 'give' } },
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
      key: 'give',
      n: input.give ?? 0,
      title: input.give === 1 ? 'Order waiting to be given out' : 'Orders waiting to be given out',
      detail: '',
      go: 'Open ready to assign',
      to: { to: '/team', search: { tab: 'give' } },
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

type DeptLoad = ReturnType<typeof deptLoad>[number]

const workLine = (d: DeptLoad): WorkLine => ({ dept: d.dept, staff: `${d.inn} of ${d.all}`, work: loadText(d.load, d.target), room: canTakeMore(d) })

export const deptLines = (rows: readonly LoadRow[]): WorkLine[] => deptLoad(rows).map(workLine)

const EMPTY = { load: 0, target: 0, inn: 0, all: 0 }

const firstDept = (p: { departments: string[] }): string => p.departments[0] ?? ''

export function serverWork(depts: readonly { code: string; name: string }[], cap: WireCapacity, name: (code: string) => string): WorkLine[] {
  const rest = [...new Set(cap.people.map(firstDept))].filter((c) => !depts.some((d) => d.code === c)).map((code) => ({ code, name: code ? name(code) : 'No department' }))
  return [...depts, ...rest].map((x) => workLine({ ...(deptLoad(serverLoad({ ...cap, people: cap.people.filter((p) => firstDept(p) === x.code) }))[0] ?? EMPTY), dept: x.name }))
}
