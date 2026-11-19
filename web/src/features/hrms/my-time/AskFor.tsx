import { useState } from 'react'
import type { Person } from '@/data/types'
import { useSession } from '@/domain/auth/SessionProvider'
import { useTimeclock } from '@/domain/attendance/TimeclockProvider'
import { requestCorrection } from '@/domain/attendance/timeclock'
import { useTimeRules } from '@/domain/attendance/timeRules'
import { worked } from '@/domain/attendance/workingDay'
import { useStageName } from '@/domain/company/naming'
import { useLeaveBalance } from '@/domain/leave/balance'
import { managerOf } from '@/domain/leave/leave'
import { useLeaveTypes } from '@/domain/leave/leaveStore'
import { LOAN_POLICY, policyCheck } from '@/domain/loans/loans'
import { useLoans } from '@/domain/loans/loanStore'
import { useStaff } from '@/domain/people/roster'
import { LeaveForm } from '@/shared/editors/requests/LeaveForm'
import { hasQuota } from '@/shared/editors/requests/leaveText'
import { LoanAskForm } from '@/shared/editors/requests/LoanAskForm'
import { now } from '@/shared/lib/clock'
import { iso, toIst } from '@/shared/lib/format'
import { Banner } from '@/shared/ui/Banner'
import { Btn } from '@/shared/ui/Button'
import { FormActions } from '@/shared/ui/Form'
import { List, ListItem } from '@/shared/ui/List'
import { useUi } from '@/shared/ui/UiProvider'
import { CorrectionForm } from './forms/CorrectionForm'
import { OvertimeForm } from './forms/OvertimeForm'
import { SwapForm } from './forms/SwapForm'
import { loanDecider } from './myRequests'
import type { AskKind } from './myTime'

const STEP: Record<AskKind, { name: string; title: string }> = {
  leave: { name: 'Leave', title: 'When are you off?' },
  fix: { name: 'Punch correction', title: 'Which punch is wrong?' },
  ot: { name: 'Overtime', title: 'Which extra time?' },
  swap: { name: 'Shift swap', title: 'Who takes which shift?' },
  adv: { name: 'Advance', title: 'How much, and over how long?' },
}

const KINDS = Object.keys(STEP) as AskKind[]

const peersOf = (staff: readonly Person[], me: Person): Person[] =>
  staff.filter((x) => x.id !== me.id && x.active !== false && x.dep.some((d) => me.dep.includes(d)))

function useRefusals(): Record<AskKind, string | null> {
  const { me } = useSession()
  const staff = useStaff()
  const clock = useTimeclock()
  const { loans } = useLoans()
  const advance = policyCheck('advance', 0, 0, 0, loans.filter((l) => l.who === me.id))
  return {
    leave: null,
    fix: null,
    ot: clock.markOf(me.id)?.out ? null : 'Claim overtime after you check out.',
    swap: peersOf(staff, me).length ? null : 'Nobody else is in your department.',
    adv: advance.ok ? null : 'You already have a salary advance open — one at a time.',
  }
}

function AskMenu({ onPick }: { onPick: (kind: AskKind) => void }) {
  const { me } = useSession()
  const stageName = useStageName()
  const types = useLeaveTypes()
  const balance = useLeaveBalance(me.id)
  const { otAfterMins } = useTimeRules()
  const refusals = useRefusals()
  const left = types
    .filter(hasQuota)
    .map((t) => `${t.n} ${balance[t.k]?.left ?? 0}`)
    .join(' · ')
  const says: Record<AskKind, string> = {
    leave: left ? `Days left: ${left}` : 'Time off, with the days it takes from your balance',
    fix: 'A check-in, check-out or break that was recorded wrong',
    ot: `Time you worked beyond ${otAfterMins / 60} hours`,
    swap: `Someone in ${stageName(me.dep[0] ?? '') || 'your department'} takes one of your shifts`,
    adv: `Up to ${LOAN_POLICY.advancePctOfNet}% of a month’s net pay, taken back from your payslips`,
  }
  return (
    <List>
      {KINDS.map((k) => (
        <ListItem key={k} wrap title={STEP[k].name} detail={refusals[k] ?? says[k]} {...(refusals[k] ? { disabled: true } : { onClick: () => onPick(k), right: <span aria-hidden>›</span> })} />
      ))}
    </List>
  )
}

function AskStep({ kind, day, onBack }: { kind: AskKind; day: Date | undefined; onBack: () => void }) {
  const { me } = useSession()
  const staff = useStaff()
  const clock = useTimeclock()
  const { closeModal, toast } = useUi()
  const refusals = useRefusals()
  const [refused] = useState(refusals[kind])
  const decider = managerOf(me)?.n ?? null
  const done = () => {
    closeModal()
    toast({ title: 'Sent. It is at the top of My requests.' })
  }
  const sent = (no: string | null) => {
    if (!no) done()
    return no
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
  if (kind === 'leave')
    return <LeaveForm personId={me.id} startOn={day ? iso(day) : undefined} cancelLabel="Back" sendLabel={decider ? `Send to ${decider}` : 'Send'} onSent={done} onCancel={onBack} />
  if (kind === 'fix')
    return <CorrectionForm day={day ?? toIst(now())} decider={decider} cancelLabel="Back" onCancel={onBack} onSubmit={(d, ask) => sent(requestCorrection(me, me.id, d, ask))} />
  if (kind === 'ot') {
    const mark = clock.markOf(me.id)
    return (
      <OvertimeForm
        workedMins={mark?.out ? worked(mark) - (mark.breakMins ?? 0) : 0}
        decider={decider}
        cancelLabel="Back"
        onCancel={onBack}
        onSubmit={(date, minutes, why) => sent(clock.claimOvertime(me.id, date, minutes, why))}
      />
    )
  }
  if (kind === 'swap')
    return <SwapForm from={me.id} peers={peersOf(staff, me)} decider={decider} cancelLabel="Back" onCancel={onBack} onSubmit={(to, date, why) => sent(clock.requestSwap(me.id, to, date, why))} />
  const pays = loanDecider(staff, me)
  return <LoanAskForm kind="advance" cancelLabel="Back" {...(pays ? { sendLabel: `Send to ${pays}` } : {})} onDone={done} onCancel={onBack} />
}

export function useAskFor(): (kind?: AskKind, day?: Date) => void {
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
