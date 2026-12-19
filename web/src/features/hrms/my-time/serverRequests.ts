import type { ChipKind } from '@/data/types'
import type { WireCorrection, WireOvertime, WireSwap } from '@/domain/attendance/attendance.api'
import { placeName } from '@/domain/attendance/place'
import { CORRECTION_KIND, DECISION_STATE, SWAP_STATE, minutesText } from '@/domain/attendance/attendance.map'
import { inr2 } from '@/domain/company/money'
import type { WireCompOff, WireRequest } from '@/domain/leave/leave.api'
import { STATUS, compKindText, compOffState, daysText, plural, spanText } from '@/domain/leave/leave.map'
import type { WireLoan } from '@/domain/loans/loans.api'
import { KIND_LABEL, STATUS_LABEL, money } from '@/domain/loans/loans.map'
import { dayLabel } from '@/shared/lib/ist'
import type { RequestStatus } from '@/shared/ui/RequestCard'
import { leaveRequestId, type MyRequest } from './requestRows'

type Row = Omit<MyRequest, 'withdraw'> & { leave?: WireRequest }

const status = ([label, kind]: [string, ChipKind]): RequestStatus => ({ label, kind })

const at = (day: string): number => Date.parse(day) || 0

export function serverRequests({
  mineId,
  leave,
  compOffs,
  corrections,
  overtime,
  swaps,
  loans,
}: {
  mineId: string | undefined
  leave: readonly WireRequest[]
  compOffs: readonly WireCompOff[]
  corrections: readonly WireCorrection[]
  overtime: readonly WireOvertime[]
  swaps: readonly WireSwap[]
  loans: readonly WireLoan[]
}): Row[] {
  if (!mineId) return []
  const rows: Row[] = [
    ...leave
      .filter((r) => r.staff_member_id === mineId)
      .map((r) => ({
        id: leaveRequestId(r.id),
        kind: r.type_name,
        fact: `${spanText(r)} · ${plural(r.days, 'day')}${r.unpaid_days && Number(r.unpaid_days) ? ` · ${daysText(r.unpaid_days)} unpaid` : ''}`,
        status: status(STATUS[r.status]),
        at: at(r.starts_on),
        leave: r,
      })),
    ...compOffs
      .filter((c) => c.staff_member_id === mineId)
      .map((c) => ({ id: `comp:${c.id}`, kind: 'Time off later', fact: `${dayLabel(c.work_on)} · ${compKindText(c.kind)} · ${plural(c.days, 'day')}`, status: status(compOffState(c.status)), at: at(c.work_on) })),
    ...corrections
      .filter((r) => r.staff_member_id === mineId)
      .map((r) => ({ id: `fix:${r.id}`, kind: 'Attendance correction', fact: `${dayLabel(r.work_on)} · ${CORRECTION_KIND[r.kind]}${r.location ? ` · ${placeName(r.location)}` : ''}`, status: status(DECISION_STATE(r.decision)), at: at(r.work_on) })),
    ...overtime
      .filter((o) => o.staff_member_id === mineId)
      .map((o) => ({ id: `ot:${o.id}`, kind: 'Overtime', fact: `${dayLabel(o.work_on)} · ${minutesText(o.minutes)}`, status: status(DECISION_STATE(o.decision)), at: at(o.work_on) })),
    ...swaps
      .filter((s) => s.requester_staff_member_id === mineId)
      .map((s) => ({ id: `swap:${s.id}`, kind: 'Shift swap', fact: `${dayLabel(s.work_on)} · ${s.cover_name} takes your shift`, status: status(SWAP_STATE(s)), at: at(s.work_on) })),
    ...loans
      .filter((l) => l.staff_member_id === mineId)
      .map((l) => ({
        id: `loan:${l.id}`,
        kind: KIND_LABEL[l.kind],
        fact: `${inr2(money(l.amount))} · ${inr2(money(l.emi))} a month`,
        status: status(STATUS_LABEL[l.status]),
        at: at(l.requested_at),
      })),
  ]
  return rows.sort((a, b) => b.at - a.at)
}
