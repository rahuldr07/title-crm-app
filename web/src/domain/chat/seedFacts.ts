import type { DayMark, Person } from '@/data/types'
import { presenceOf } from '@/domain/attendance/presence'
import { shiftOf } from '@/domain/attendance/workingDay'
import { staffDay } from '@/domain/leave/leave'
import { currentLeave } from '@/domain/leave/leaveStore'
import { addressOf, type EditedOrder } from '@/domain/orders/orders'
import { ownerOf } from '@/domain/orders/mine'
import { whoName } from '@/domain/people/roster'
import { midnight, toIst } from '@/shared/lib/format'
import type { Presence } from './chat'
import type { ChatOrder } from './source'

const DAY_MS = 86_400_000

function istClock(at: Date, hhmm: string, ahead: boolean): Date {
  const [h = 0, m = 0] = hhmm.split(':').map(Number)
  const shown = toIst(at)
  shown.setHours(h, m, 0, 0)
  const t = at.getTime() + (shown.getTime() - toIst(at).getTime())
  if (ahead) return new Date(t <= at.getTime() ? t + DAY_MS : t)
  return new Date(t > at.getTime() ? t - DAY_MS : t)
}

export function presenceFor(p: Person, at: Date, mark: DayMark | null): Presence {
  const state = presenceOf(p, at, mark)
  if (state === 'leave') {
    const today = staffDay(at).getTime()
    const l = currentLeave().find((x) => x.who === p.id && x.st === 'approved' && midnight(x.from).getTime() <= today && midnight(x.to).getTime() >= today)
    return { kind: 'leave', until: l?.to ?? staffDay(at) }
  }
  if (state === 'in' && mark) return { kind: 'in', since: istClock(at, mark.in, false) }
  if (state === 'break' && mark) return { kind: 'break', since: istClock(at, mark.breakIn ?? mark.in, false) }
  return { kind: 'off', back: istClock(at, shiftOf(p).from, true) }
}

export function orderFact(o: EditedOrder, works: boolean): ChatOrder {
  const holder = ownerOf(o)
  return {
    id: o.id,
    client: o.cl,
    address: addressOf(o),
    status: o.stt,
    holder: holder ? whoName(holder) : null,
    due: o.due,
    sent: o.sentAt ?? null,
    works,
  }
}
