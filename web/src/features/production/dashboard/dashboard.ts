import type { Order } from '@/data/types'
import type { Exception } from '@/domain/assignment/engine'
import { curStageOf, isHeld, orderPlan } from '@/domain/assignment/sla'
import { orderAsEdited, orderById } from '@/domain/orders/orders'
import { ownerOf } from '@/domain/orders/ordersFilter'
import { deliveryOf, dueMeta, isOpen, orderState } from '@/domain/orders/orderState'
import { personById } from '@/domain/people/roster'
import type { BarListRow } from '@/shared/ui/BarCharts'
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
}): Need[] {
  const { late, nobody, approvals, look } = input
  const rows: Need[] = [
    { key: 'late', n: late, title: `${late} ${late === 1 ? 'order is' : 'orders are'} past due`, detail: input.oldestLate ?? '', go: 'See them in Orders', to: { to: '/orders', search: { pill: 'late' } } },
    {
      key: 'nobody',
      n: input.mayPlace ? nobody : 0,
      title: `${nobody} ${nobody === 1 ? 'stage has nobody on it' : 'stages have nobody on them'}`,
      detail: input.firstCheckpoint ?? '',
      go: 'Give them out',
      to: { to: '/team', search: { tab: 'place' } },
    },
    {
      key: 'waiting',
      n: input.mayDecide ? approvals : 0,
      title: `${approvals} ${approvals === 1 ? 'request is' : 'requests are'} waiting for your answer`,
      detail: '',
      go: 'Open Approvals',
      to: { to: '/approvals' },
    },
    { key: 'look', n: look, title: `${look} ${look === 1 ? 'person needs' : 'people need'} a look`, detail: '', go: 'Open Team', to: { to: '/team', search: { view: 'look' } } },
  ]
  return rows.filter((r) => r.n > 0)
}

export function oldestLate(orders: readonly Order[], stageName: (k: string) => string): string | undefined {
  const [o] = orders.filter((x) => orderState(x) === 'late').sort((a, b) => +a.due - +b.due)
  if (!o) return undefined
  const stage = curStageOf(o)
  const who = o.srv?.holder?.name ?? personById(ownerOf(o))?.n
  const late = dueMeta(o.due).late
  return `The oldest is ${o.id}${late ? `, ${late} late` : ''}${stage ? `, in ${stageName(stage)} ${who ? `with ${who}` : 'with nobody on it'}` : ''}.`
}

export function checkpointText(at: Date | undefined, ref: Date): string | undefined {
  if (!at) return undefined
  const gap = spanText(Math.abs(+at - +ref))
  const when = `${iso(at) === iso(ref) ? fmtTime(at) : fmtDT(at)} ${TZ}`
  return +at < +ref ? `The first checkpoint was at ${when}, ${gap} ago.` : `The first checkpoint is at ${when}, in ${gap}.`
}

export function firstCheckpoint(list: readonly Exception[]): Date | undefined {
  const at = list.flatMap((e) => {
    const base = orderById(e.o.id)
    return (base ? orderPlan(orderAsEdited(base)).rows.find((r) => r.stage === e.stage)?.at : undefined) ?? []
  })
  return at.sort((a, b) => +a - +b)[0]
}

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

export interface Loaded {
  dept: string
  load: number
  target: number
  in: boolean
}

const sum = (rows: readonly Loaded[], of: (r: Loaded) => number): number => rows.reduce((n, r) => n + of(r), 0)

export function deptBars(rows: readonly Loaded[]): BarListRow[] {
  return [...new Set(rows.map((r) => r.dept))].map((dept) => {
    const all = rows.filter((r) => r.dept === dept)
    const inn = all.filter((r) => r.in)
    const load = sum(inn, (r) => r.load)
    const target = sum(inn, (r) => r.target)
    return {
      id: dept,
      label: dept,
      sub: `${inn.length} of ${all.length} in`,
      segs: [{ tone: 'accent', value: target > 0 ? (load / target) * 100 : 0 }],
      value: target > 0 ? `${load} of ${target}` : String(load),
      valueSub: !inn.length ? 'nobody in' : target <= 0 ? 'no target set' : target > load ? `room for ${target - load}` : 'full',
    }
  })
}
