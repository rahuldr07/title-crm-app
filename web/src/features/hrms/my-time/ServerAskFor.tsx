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
import { Banner } from '@/shared/ui/Banner'
import { Btn } from '@/shared/ui/Button'
import { Field, FormActions } from '@/shared/ui/Form'
import { List, ListItem } from '@/shared/ui/List'
import { Seg } from '@/shared/ui/Seg'
import { useUi } from '@/shared/ui/UiProvider'
import { CorrectionForm, OvertimeClaimForm, SwapAskForm } from '@/shared/ui/clock/RequestForms'
import type { AskKind } from './myTime'

const STEP: Record<AskKind, { name: string; title: string }> = {
  leave: { name: 'Leave', title: 'When are you off?' },
  fix: { name: 'Punch correction', title: 'Which punch is wrong?' },
  ot: { name: 'Overtime', title: 'Which extra time?' },
  swap: { name: 'Shift swap', title: 'Who takes which shift?' },
  adv: { name: 'Advance', title: 'How much, and over how long?' },
}

const KINDS = Object.keys(STEP) as AskKind[]

function usePeers(): { id: string; name: string }[] {
  const book = useAttendanceBook()
  const staff = useStaff()
  const mine = book.today?.day.staff_member_id
  const me = staff.find((p) => p.id === mine)
  return staff.filter((p) => p.id !== mine && p.active !== false && me && p.dep.some((d) => me.dep.includes(d))).map((p) => ({ id: p.id, name: p.n }))
}

function useRefusals(): Record<AskKind, string | null> {
  const attendance = useAttendanceBook()
  const leave = useLeaveBook()
  const loans = useLoansBook()
  const peers = usePeers()
  return {
    leave: leaveRefusal(leave, 'Asking for leave', 'request', 'types'),
    fix: attendanceRefusal(attendance, 'Asking for a punch correction', 'punch', 'corrections'),
    ot: attendanceRefusal(attendance, 'Claiming overtime', 'punch', 'overtime'),
    swap: attendanceRefusal(attendance, 'Asking for a shift swap', 'punch', 'swaps') ?? (peers.length ? null : 'Nobody else is in your department.'),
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
  return (
    <List>
      {KINDS.map((k) => (
        <ListItem key={k} wrap title={STEP[k].name} detail={refusals[k] ?? says[k]} {...(refusals[k] ? { disabled: true } : { onClick: () => onPick(k), right: <span aria-hidden>›</span> })} />
      ))}
    </List>
  )
}

function OvertimeStep({ onDone, onBack }: { onDone: () => void; onBack: () => void }) {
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
  const { closeModal, toast } = useUi()
  const refusals = useRefusals()
  const peers = usePeers()
  const [refused] = useState(refusals[kind])
  const done = () => {
    closeModal()
    toast({ title: 'Sent. It is at the top of My requests.' })
  }
  if (refused)
    return (
      <>
        <Banner tone="warning">{refused}</Banner>
        <FormActions>
          <Btn variant="outline" onClick={onBack}>
            Back
          </Btn>
        </FormActions>
      </>
    )
  if (kind === 'leave') return <ApplyForm {...(day ? { start: iso(day) } : {})} cancelLabel="Back" onDone={done} onCancel={onBack} />
  if (kind === 'fix') return <CorrectionForm cancelLabel="Back" onDone={done} onCancel={onBack} />
  if (kind === 'ot') return <OvertimeStep onDone={done} onBack={onBack} />
  if (kind === 'swap') return <SwapAskForm peers={peers} cancelLabel="Back" onDone={done} onCancel={onBack} />
  return <LoanAskForm kind="advance" cancelLabel="Back" sendLabel="Send" onDone={done} onCancel={onBack} />
}

export function useServerAskFor(): (kind?: AskKind, day?: Date) => void {
  const { openModal } = useUi()
  function ask(kind?: AskKind, day?: Date): void {
    openModal(
      kind
        ? { title: STEP[kind].title, description: `Step 2 of 2 · ${STEP[kind].name}`, body: <AskStep kind={kind} day={day} onBack={() => ask()} /> }
        : { title: 'What do you want to ask for?', description: 'Step 1 of 2', body: <AskMenu onPick={(k) => ask(k)} /> },
    )
  }
  return ask
}
