import type { Delivery } from '@/data/deliveries'
import { whoName } from '@/domain/people/roster'
import { orderAsEdited, orderById, orderStates } from './orders'

const hours = (from: Date, to: Date): number => Math.max(0, (to.getTime() - from.getTime()) / 36e5)

export function sessionDeliveries(): Delivery[] {
  return Object.entries(orderStates()).flatMap(([id, w]) => {
    const base = orderById(id)
    if (!base || !w.sentAt) return []
    const o = orderAsEdited(base, w)
    if (!o.done) return []
    const st: Record<string, number> = {}
    let from = o.recv
    for (const e of w.events) {
      if (!e.stage) continue
      st[e.stage] = hours(from, e.at)
      from = e.at
    }
    const by = Object.fromEntries(Object.keys(st).flatMap((s) => (o.a[s] ? [[s, o.a[s]]] : []))) as Record<string, string>
    const sent = w.sentAt
    return [
      {
        id,
        d: sent,
        cl: o.cl,
        pr: o.pr,
        slaH: Math.round(hours(o.recv, o.due)),
        st,
        by,
        byName: Object.fromEntries(Object.entries(by).map(([s, who]) => [s, whoName(who)])),
        hrs: hours(o.recv, sent),
        late: sent.getTime() > o.due.getTime(),
      },
    ]
  })
}
