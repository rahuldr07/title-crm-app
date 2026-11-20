import type { Overtime } from '@/data/hrms'
import type { Leave, LeaveType, LoanRecord, Person, Regularisation, Swap } from '@/data/types'
import { holidayOn, restDay } from '@/domain/attendance/month'
import { placeName } from '@/domain/attendance/place'
import { hm } from '@/domain/attendance/workingDay'
import { inr } from '@/domain/company/money'
import { leaveSpan } from '@/domain/leave/leave'
import { whoName } from '@/domain/people/roster'
import { fmtDate, fmtUsDate, parseUsDate, r2 } from '@/shared/lib/format'
import type { RequestStatus } from '@/shared/ui/RequestCard'

export interface MyRequest {
  id: string
  kind: string
  fact: string
  status: RequestStatus
  at: number
  withdraw?: () => void
}

const APPROVED: RequestStatus = { kind: 'v', label: 'Approved' }
const DECLINED: RequestStatus = { kind: 'n', label: 'Declined' }
const UNDECIDED: RequestStatus = { kind: 'r', label: 'Waiting for a decision' }
const WITHDRAWN: RequestStatus = { kind: 'n', label: 'Withdrawn' }

const waiting = (decider: string | null): RequestStatus => ({ kind: 'r', label: decider ? `Waiting for ${decider}` : 'Waiting' })

const days = (n: number) => `${r2(n)} day${n === 1 ? '' : 's'}`

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

function offDays(from: Date, to: Date): string {
  const off: string[] = []
  for (let d = new Date(from); d <= to; d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)) {
    const h = holidayOn(d)
    if (h || restDay(d)) off.push(`${DAY_NAMES[d.getDay()]} ${d.getDate()} is ${h ? `${h.n}, a holiday` : 'your day off'}`)
  }
  return off.length ? ` (${off.join('; ')})` : ''
}

export const leaveRequestId = (id: string): string => `leave:${id}`

export function seedRequests({
  me,
  leave,
  types,
  corrections,
  swaps,
  overtime,
  loans,
  decider,
}: {
  me: Person
  leave: readonly Leave[]
  types: readonly LeaveType[]
  corrections: readonly Regularisation[]
  swaps: readonly Swap[]
  overtime: readonly Overtime[]
  loans: readonly LoanRecord[]
  decider: string | null
}): Omit<MyRequest, 'withdraw'>[] {
  const decided = (st: string): RequestStatus => (st === 'pending' ? waiting(decider) : st === 'approved' ? APPROVED : st === 'cancelled' ? WITHDRAWN : DECLINED)
  return [
    ...leave
      .filter((l) => l.who === me.id)
      .map((l) => ({
        id: leaveRequestId(l.id),
        kind: types.find((t) => t.k === l.type)?.n ?? l.type,
        fact: `${leaveSpan(l)} · ${days(l.days)}${l.overBalance ? ` · ${days(l.overBalance)} unpaid` : ''}${l.st === 'rejected' ? '' : offDays(l.from, l.to)}`,
        status: decided(l.st),
        at: +l.from,
      })),
    ...corrections
      .filter((r) => r.who === me.id)
      .map((r) => ({ id: `fix:${r.id}`, kind: 'Punch correction', fact: `${fmtDate(r.d)} · ${r.was} → ${r.ask}${r.place ? ` · ${placeName(r.place)}` : ''}`, status: decided(r.st), at: +r.d })),
    ...swaps
      .filter((x) => x.from === me.id)
      .map((x) => ({ id: `swap:${x.id}`, kind: 'Shift swap', fact: `${fmtUsDate(x.d)} · ${whoName(x.to)} takes your shift`, status: decided(x.st), at: +parseUsDate(x.d) || 0 })),
    ...overtime
      .filter((o) => o.who === me.id)
      .map((o) => ({ id: `ot:${o.id}`, kind: 'Overtime', fact: `${fmtUsDate(o.d)} · ${hm(o.mins)}`, status: decided(o.st), at: +parseUsDate(o.d) || 0 })),
    ...loans
      .filter((l) => l.who === me.id)
      .map((l) => ({
        id: `loan:${l.id}`,
        kind: l.kind === 'loan' ? 'Staff loan' : 'Salary advance',
        fact: `${inr(l.amt)} · ${inr(l.emi)} a month`,
        status: l.st === 'requested' ? UNDECIDED : l.st === 'rejected' ? DECLINED : APPROVED,
        at: +l.reqAt,
      })),
  ].sort((a, b) => b.at - a.at)
}
