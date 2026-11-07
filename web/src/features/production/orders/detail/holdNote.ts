import type { Order, OrderStatus } from '@/data/types'
import { DOC_REQ, pausesClock } from '@/domain/assignment/sla'
import { stageName } from '@/domain/company/naming'
import { availOn } from '@/domain/leave/leave'
import { currentStaff, whoName } from '@/domain/people/roster'
import { now } from '@/shared/lib/clock'

export function holdNote(o: Pick<Order, 'id' | 'a'>, to: OrderStatus, back: string): string {
  const doc = stageName(DOC_REQ)
  const holder = o.a[DOC_REQ]
  const clock = pausesClock(to) ? 'The SLA clock stops while it waits. ' : ''
  if (to !== 'docreq') return `${clock}Taking it off sends it back to ${back}.`
  if (holder) return `${clock}${doc} takes it: ${whoName(holder)}, and finishing it sends it back to ${back}.`
  const team = currentStaff().filter((s) => s.dep.includes(DOC_REQ) && s.active !== false)
  const away = team.length && !team.some((s) => availOn(s, now()) === 'ok') ? ` (${team.map((s) => s.n).join(' and ')} ${team.length === 1 ? 'is' : 'are'} away)` : ''
  return `Nobody holds ${doc}${away}; the SLA clock keeps running. Finishing it returns it to ${back}.`
}
