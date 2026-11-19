import type { Overtime } from '@/data/hrms'
import type { Leave, LeaveType, LoanRecord, Person, Regularisation, Swap } from '@/data/types'
import { hm } from '@/domain/attendance/workingDay'
import { inr } from '@/domain/company/money'
import { leaveSpan } from '@/domain/leave/leave'
import { can } from '@/domain/auth/permissions'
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
const WITHDRAWN: RequestStatus = { kind: 'n', label: 'Withdrawn' }

const waiting = (decider: string | null): RequestStatus => ({ kind: 'r', label: decider ? `Waiting for ${decider}` : 'Waiting' })

const days = (n: number) => `${r2(n)} day${n === 1 ? '' : 's'}`

export const loanDecider = (staff: readonly Person[], me: Person): string | null =>
  staff.find((p) => p.id !== me.id && p.active !== false && can(p, 'pricing'))?.n ?? null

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
  loanDecider = null,
}: {
  me: Person
  leave: readonly Leave[]
  types: readonly LeaveType[]
  corrections: readonly Regularisation[]
  swaps: readonly Swap[]
  overtime: readonly Overtime[]
  loans: readonly LoanRecord[]
  decider: string | null
  loanDecider?: string | null
}): Omit<MyRequest, 'withdraw'>[] {
  const decided = (st: string): RequestStatus => (st === 'pending' ? waiting(decider) : st === 'approved' ? APPROVED : st === 'cancelled' ? WITHDRAWN : DECLINED)
  return [
    ...leave
      .filter((l) => l.who === me.id)
      .map((l) => ({
        id: leaveRequestId(l.id),
        kind: types.find((t) => t.k === l.type)?.n ?? l.type,
        fact: `${leaveSpan(l)} · ${days(l.days)}${l.overBalance ? ` · ${days(l.overBalance)} unpaid` : ''}`,
        status: decided(l.st),
        at: +l.from,
      })),
    ...corrections
      .filter((r) => r.who === me.id)
      .map((r) => ({ id: `fix:${r.id}`, kind: 'Punch correction', fact: `${fmtDate(r.d)} · ${r.was} → ${r.ask}`, status: decided(r.st), at: +r.d })),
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
        status: l.st === 'requested' ? waiting(loanDecider) : l.st === 'rejected' ? DECLINED : APPROVED,
        at: +l.reqAt,
      })),
  ].sort((a, b) => b.at - a.at)
}
