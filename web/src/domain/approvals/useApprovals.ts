import { useEffect, useMemo } from 'react'
import { attendanceRefusal, useAttendanceBook } from '@/domain/attendance/attendanceBook'
import { useLedger } from '@/domain/attendance/timeclock'
import { useAttendanceWrites } from '@/domain/attendance/useAttendanceServer'
import { useSession } from '@/domain/auth/SessionProvider'
import { leaveRefusal, useLeaveBook } from '@/domain/leave/leaveBook'
import { useLeave, useLeavePolicy, useLeaveTypes } from '@/domain/leave/leaveStore'
import { useLeaveWrites } from '@/domain/leave/useLeaveServer'
import { useLoans } from '@/domain/loans/loanStore'
import { loanRefusal, useLoansBook } from '@/domain/loans/loansBook'
import { useLoanWrites } from '@/domain/loans/useLoansServer'
import { useClaims } from '@/domain/payroll/claims'
import { useOvertime } from '@/domain/payroll/overtime'
import { useStaff } from '@/domain/people/roster'
import { approvalCount } from './approvalCount'
import type { ApprovalRow } from './approvals'
import { seedRows } from './seedRows'
import { serverRows } from './serverRows'

export function useApprovals(): { waiting: ApprovalRow[]; mine: ApprovalRow[]; loading: boolean; fault: string | null } {
  const { me, can, authority } = useSession()
  const server = authority === 'server'
  const requests = useLeave()
  const policy = useLeavePolicy()
  const types = useLeaveTypes()
  const { corrections, swaps } = useLedger()
  const overtime = useOvertime()
  const { loans: loanList } = useLoans()
  const claims = useClaims()
  const staff = useStaff()
  const leave = useLeaveBook()
  const attendance = useAttendanceBook()
  const loans = useLoansBook()
  const writes = { leave: useLeaveWrites(), attendance: useAttendanceWrites(), loans: useLoanWrites() }
  const seed = useMemo(
    () => (server ? null : seedRows(me, can, { leave: requests, corrections, swaps, overtime, loans: loanList, claims })),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- seedRows reads the policy, the kinds of leave and the roster through their stores
    [server, me, can, requests, corrections, swaps, overtime, loanList, claims, policy, types, staff],
  )
  if (seed) return { ...seed, loading: false, fault: null }
  const rows = serverRows({ leave, attendance, loans }, writes, attendance.today?.day.staff_member_id, can('pricing'))
  const loading = (can('leave.request') && !leave.server) || (can('attendance.punch') && !attendance.server) || (can('loans.request') && !loans.server)
  const fault =
    (leave.caps.approve ? (leaveRefusal(leave, 'Deciding leave', 'approve', 'requests') ?? leaveRefusal(leave, 'Deciding comp-offs', 'approve', 'compOffs')) : null) ??
    (attendance.caps.corrections ? attendanceRefusal(attendance, 'Deciding corrections', 'corrections', 'corrections') : null) ??
    (attendance.caps.overtime ? attendanceRefusal(attendance, 'Deciding overtime', 'overtime', 'overtime') : null) ??
    (attendance.caps.swaps ? attendanceRefusal(attendance, 'Deciding shift swaps', 'swaps', 'swaps') : null) ??
    (loans.caps.approve ? loanRefusal(loans, 'Deciding loans and advances', 'approve', 'loans') : null)
  return { ...rows, loading, fault }
}

export function useApprovalWatch(): void {
  const n = useApprovals().waiting.length
  useEffect(() => {
    approvalCount.set(n)
  }, [n])
}
