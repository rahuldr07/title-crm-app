import { useState } from 'react'
import { attendanceRefusal, useAttendanceBook } from '@/domain/attendance/attendanceBook'
import { daysText } from '@/domain/leave/leave.map'
import { leaveRefusal, useLeaveBook } from '@/domain/leave/leaveBook'
import { loanRefusal, useLoansBook } from '@/domain/loans/loansBook'
import { useStaff } from '@/domain/people/roster'
import { ApplyForm } from '@/shared/editors/requests/ApplyForm'
import { CompOffClaimForm } from '@/shared/editors/requests/CompOffClaimForm'
import { LoanAskForm } from '@/shared/editors/requests/LoanAskForm'
import { iso } from '@/shared/lib/format'
import type { ToastSpec } from '@/shared/lib/toastSpec'
import { Field } from '@/shared/ui/Form'
import { Seg } from '@/shared/ui/Seg'
import { CorrectionForm, OvertimeClaimForm, SwapAskForm } from '@/shared/ui/clock/RequestForms'
import { AskList, Refusable, useAskModal, useSent, type Refusals } from './AskFlow'
import type { AskKind } from './myTime'

function usePeers(): { id: string; name: string }[] | null {
  const attendance = useAttendanceBook()
  const leave = useLeaveBook()
  const staff = useStaff()
  const mine = attendance.today?.day.staff_member_id ?? leave.balances?.staff_member_id
  const me = staff.find((p) => p.id === mine)
  if (!me) return null
  return staff.filter((p) => p.id !== me.id && p.active !== false && p.dep.some((d) => me.dep.includes(d))).map((p) => ({ id: p.id, name: p.n }))
}

function useRefusals(): Refusals {
  const attendance = useAttendanceBook()
  const leave = useLeaveBook()
  const loans = useLoansBook()
  const peers = usePeers()
  return {
    leave: leaveRefusal(leave, 'Asking for leave', 'request', 'types'),
    fix: attendanceRefusal(attendance, 'Asking for a punch correction', 'punch', 'corrections'),
    ot: attendanceRefusal(attendance, 'Claiming overtime', 'punch', 'overtime'),
    swap:
      attendanceRefusal(attendance, 'Asking for a shift swap', 'punch', 'swaps') ??
      (peers === null
        ? (attendanceRefusal(attendance, 'Asking for a shift swap', 'punch', 'today') ?? 'Your staff record could not be read. Reload to try again.')
        : peers.length
          ? null
          : 'Nobody else is in your department.'),
    adv: loanRefusal(loans, 'Asking for an advance', 'request', 'loans'),
  }
}

function AskMenu({ onPick }: { onPick: (kind: AskKind) => void }) {
  const leave = useLeaveBook()
  const loans = useLoansBook()
  const refusals = useRefusals()
  const left = (leave.balances?.balances ?? [])
    .filter((b) => !b.is_comp_off)
    .map((b) => `${b.name} ${daysText(b.left)}`)
    .join(' · ')
  const share = loans.settings ? loans.settings.advance_bps_of_monthly / 100 : null
  const says: Record<AskKind, string> = {
    leave: left ? `Days left: ${left}` : 'Time off, with the days it takes from your balance',
    fix: 'A check-in or check-out that was recorded wrong',
    ot: 'Time you worked beyond your shift',
    swap: 'Someone in your department takes one of your shifts',
    adv: share ? `Up to ${share}% of a month’s pay, taken back from your payslips` : 'Money ahead of payday, taken back from your payslips',
  }
  return <AskList refusals={refusals} says={says} onPick={onPick} />
}

function OvertimeStep({ onDone, onBack }: { onDone: (m?: string | ToastSpec) => void; onBack: () => void }) {
  const leave = useLeaveBook()
  const [as, setAs] = useState<'pay' | 'later'>('pay')
  const claim = as === 'pay' ? <OvertimeClaimForm cancelLabel="Back" onDone={onDone} onCancel={onBack} /> : <CompOffClaimForm cancelLabel="Back" onDone={onDone} onCancel={onBack} />
  if (!leave.eligible.length) return claim
  return (
    <>
      <Field label="Take it as" as="group">
        <Seg
          field
          value={as}
          onChange={setAs}
          options={[
            ['pay', 'Overtime pay'],
            ['later', 'Time off later'],
          ]}
        />
      </Field>
      <div className="mt-4">{claim}</div>
    </>
  )
}

function AskStep({ kind, day, onBack }: { kind: AskKind; day: Date | undefined; onBack: () => void }) {
  const refusals = useRefusals()
  const peers = usePeers()
  const done = useSent()
  return (
    <Refusable refused={refusals[kind]} onBack={onBack}>
      {kind === 'leave' ? (
        <ApplyForm {...(day ? { start: iso(day) } : {})} cancelLabel="Back" onDone={done} onCancel={onBack} />
      ) : kind === 'fix' ? (
        <CorrectionForm cancelLabel="Back" onDone={done} onCancel={onBack} />
      ) : kind === 'ot' ? (
        <OvertimeStep onDone={done} onBack={onBack} />
      ) : kind === 'swap' ? (
        <SwapAskForm peers={peers ?? []} cancelLabel="Back" onDone={done} onCancel={onBack} />
      ) : (
        <LoanAskForm kind="advance" cancelLabel="Back" sendLabel="Send" onDone={() => done()} onCancel={onBack} />
      )}
    </Refusable>
  )
}

export const useServerAskFor = (): ((kind?: AskKind, day?: Date) => void) => useAskModal(AskMenu, AskStep)
