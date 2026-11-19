import { CORRECTION_KIND, minutesText } from '@/domain/attendance/attendance.map'
import type { AttendanceBook } from '@/domain/attendance/attendanceBook'
import { istToday, type useAttendanceWrites } from '@/domain/attendance/useAttendanceServer'
import { inr2 } from '@/domain/company/money'
import { compKindText, plural, spanText } from '@/domain/leave/leave.map'
import type { LeaveBook } from '@/domain/leave/leaveBook'
import type { useLeaveWrites } from '@/domain/leave/useLeaveServer'
import { KIND_LABEL as LOAN_KIND, money } from '@/domain/loans/loans.map'
import type { LoansBook } from '@/domain/loans/loansBook'
import type { useLoanWrites } from '@/domain/loans/useLoansServer'
import { monthLabel } from '@/shared/lib/format'
import { dayDate, dayLabel, istClock, zoneLabel } from '@/shared/lib/ist'
import { fact, firstPayslip, sorted, type Approvals, type Found } from './approvals'

export interface Books {
  leave: LeaveBook
  attendance: AttendanceBook
  loans: LoansBook
}

export interface Writes {
  leave: ReturnType<typeof useLeaveWrites>
  attendance: ReturnType<typeof useAttendanceWrites>
  loans: ReturnType<typeof useLoanWrites>
}

const said = (text: string | null) => (text?.trim() ? { note: text.trim() } : {})

const sent = (o: Promise<{ error: string | null }>) => o.then((x) => x.error)

export const unpaidPayslip = (starts: string, ends: string): string => {
  const a = monthLabel(dayDate(starts))
  const b = monthLabel(dayDate(ends))
  return a === b ? `the ${a} payslip` : `the ${a} or ${b} payslip`
}

const refused = (d: 'approved' | 'declined') => (d === 'approved' ? 'approved' : 'refused')

export function serverRows({ leave, attendance, loans }: Books, writes: Writes, mineId: string | undefined, pricing: boolean): Approvals {
  const place = (canDecide: boolean, parties: string[], decides: boolean) =>
    canDecide ? 'waiting' : decides && mineId !== undefined && parties.includes(mineId) ? 'mine' : null
  const pairs: (readonly [Found, 'waiting' | 'mine' | null])[] = [
    ...leave.requests
      .filter((r) => r.status === 'waiting')
      .map((r) => {
        const unpaid = Number(r.unpaid_days) || 0
        const flags = [...(r.cover_reason ? ['Cover to check'] : []), ...(r.short_notice ? ['Short notice'] : []), ...(unpaid ? [`${plural(r.unpaid_days ?? '0', 'day')} unpaid`] : [])]
        const row: Found = {
          id: `leave:${r.id}`,
          kind: 'leave',
          whoId: r.staff_member_id,
          who: r.full_name,
          label: r.type_name,
          fact: `${spanText(r)} · ${plural(r.days, 'day')}`,
          facts: [...fact('Cover', r.cover_reason), ...fact('Unpaid', unpaid > 0 && `${plural(r.unpaid_days ?? '0', 'day')} unpaid, on ${unpaidPayslip(r.starts_on, r.ends_on)}`)],
          ...said(r.reason),
          flags,
          clean: !flags.length,
          decide: (d, note) => sent(writes.leave.decide(r.id, d, note)),
        }
        return [row, place(r.can_decide, [r.staff_member_id], leave.caps.approve)] as const
      }),
    ...attendance.corrections
      .filter((r) => r.decision === null)
      .map((r) => {
        const asks = [r.claimed_in_at && `in ${istClock(r.claimed_in_at)} ${zoneLabel()}`, r.claimed_out_at && `out ${istClock(r.claimed_out_at)} ${zoneLabel()}`].filter(Boolean).join(' · ')
        const row: Found = {
          id: `correction:${r.id}`,
          kind: 'correction',
          whoId: r.staff_member_id,
          who: r.full_name,
          label: 'Punch correction',
          fact: `${dayLabel(r.work_on)} · ${CORRECTION_KIND[r.kind]}`,
          facts: fact('Asks for', asks),
          ...said(r.reason),
          flags: [],
          clean: false,
          decide: (d, note) => sent(writes.attendance.decideCorrection(r.id, refused(d), note)),
        }
        return [row, place(r.can_decide, [r.staff_member_id], attendance.caps.corrections)] as const
      }),
    ...attendance.overtime
      .filter((o) => o.decision === null)
      .map((o) => {
        const over = o.minutes > o.computed_minutes
        const row: Found = {
          id: `overtime:${o.id}`,
          kind: 'overtime',
          whoId: o.staff_member_id,
          who: o.full_name,
          label: 'Overtime',
          fact: `${dayLabel(o.work_on)} · ${minutesText(o.minutes)}`,
          facts: [['Counted', `The clock counted ${minutesText(o.computed_minutes)} beyond the shift`]],
          ...said(o.reason),
          flags: over ? ['More than the clock counted'] : [],
          clean: !over,
          decide: (d, note) => sent(writes.attendance.decideOvertime(o.id, refused(d), note)),
        }
        return [row, place(o.can_decide, [o.staff_member_id], attendance.caps.overtime)] as const
      }),
    ...attendance.swaps
      .filter((s) => s.decision === null && s.cover_response === 'agreed')
      .map((s) => {
        const row: Found = {
          id: `swap:${s.id}`,
          kind: 'swap',
          whoId: s.requester_staff_member_id,
          who: s.requester_name,
          label: 'Shift swap',
          fact: `${dayLabel(s.work_on)} · ${s.cover_name} covers`,
          facts: [['Cover', `${s.cover_name} takes ${dayLabel(s.work_on)}`]],
          ...said(s.reason),
          flags: [],
          clean: true,
          decide: (d, note) => sent(writes.attendance.decideSwap(s.id, refused(d), note)),
        }
        return [row, place(s.can_decide, [s.requester_staff_member_id, s.cover_staff_member_id], attendance.caps.swaps)] as const
      }),
    ...leave.compOffs
      .filter((c) => c.status === 'waiting')
      .map((c) => {
        const row: Found = {
          id: `compoff:${c.id}`,
          kind: 'compoff',
          whoId: c.staff_member_id,
          who: c.full_name,
          label: 'Comp-off',
          fact: `${dayLabel(c.work_on)} · ${plural(c.days, 'day')}`,
          facts: [['Worked', `${minutesText(c.worked_minutes)} · ${compKindText(c.kind)}`], ...fact('Use by', c.expires_on && dayLabel(c.expires_on))],
          ...said(c.reason),
          flags: [],
          clean: true,
          decide: (d, note) => sent(writes.leave.decideComp(c.id, d, note)),
        }
        return [row, place(c.can_decide, [c.staff_member_id], leave.caps.approve)] as const
      }),
    ...loans.loans
      .filter((l) => l.status === 'requested')
      .map((l) => {
        const count = money(l.emi) > 0 ? Math.ceil(money(l.amount) / money(l.emi)) : 0
        const terms = `${count} instalment${count === 1 ? '' : 's'}`
        const row: Found = {
          id: `loan:${l.id}`,
          kind: 'loan',
          whoId: l.staff_member_id,
          who: l.staff_name,
          label: LOAN_KIND[l.kind],
          fact: pricing ? `${inr2(money(l.amount))} · ${terms}` : `${LOAN_KIND[l.kind]} · ${terms}`,
          facts: [['Recovery', `${pricing ? `${inr2(money(l.emi))} a month, from` : 'From'} the ${firstPayslip(dayDate(istToday()))} payslip`]],
          ...said(l.note),
          flags: [],
          clean: false,
          decide: (d, note) => sent(writes.loans.move(l.id, d === 'approved' ? 'approve' : 'reject', note)),
        }
        return [row, place(l.can_decide, [l.staff_member_id], loans.caps.approve)] as const
      }),
  ]
  return sorted(pairs)
}
