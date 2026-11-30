import type { Person } from '@/data/types'
import { useSession } from '@/domain/auth/SessionProvider'
import { OWNER_ROLE } from '@/domain/auth/permissions'
import { useTimeclock } from '@/domain/attendance/TimeclockProvider'
import { requestCorrection } from '@/domain/attendance/timeclock'
import { useTimeRules } from '@/domain/attendance/timeRules'
import { worked } from '@/domain/attendance/workingDay'
import { askOff, useAsks } from '@/domain/company/asks'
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
import { addDays, dayDate } from '@/shared/lib/ist'
import { seedToday, useSeedDayFacts } from '@/shared/hooks/useDayFacts'
import { punchText } from '@/domain/stats/personStats'
import { CorrectionForm } from './forms/CorrectionForm'
import { OvertimeForm } from './forms/OvertimeForm'
import { SwapForm } from './forms/SwapForm'
import { AskList, Refusable, useAskModal, useSent, type Refusals } from './AskFlow'
import type { AskKind } from './myTime'

const monthBefore = (day: string): string => addDays(`${day.slice(0, 7)}-01`, -1).slice(0, 7)

const peersOf = (staff: readonly Person[], me: Person): Person[] =>
  staff.filter((x) => x.id !== me.id && x.active !== false && x.dep.some((d) => me.dep.includes(d)))

function useRefusals(): Refusals {
  const { me } = useSession()
  const staff = useStaff()
  const clock = useTimeclock()
  const { loans } = useLoans()
  const advance = policyCheck('advance', 0, 0, 0, loans.filter((l) => l.who === me.id))
  const asks = useAsks()
  const off = (kind: AskKind) => (asks[kind] ? null : askOff(kind))
  return {
    leave: off('leave'),
    fix: off('fix'),
    ot: off('ot') ?? (clock.markOf(me.id)?.out ? null : 'Claim overtime after you check out.'),
    swap: off('swap') ?? (peersOf(staff, me).length ? null : 'Nobody else is in your department.'),
    adv: off('adv') ?? (advance.ok ? null : 'You already have a salary advance open. One at a time.'),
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
    fix: 'A check-in or check-out that was recorded wrong',
    ot: `Time you worked beyond ${otAfterMins / 60} hours`,
    swap: `Someone in ${stageName(me.dep[0] ?? '') || 'your department'} takes one of your shifts`,
    adv: `Up to ${LOAN_POLICY.advancePctOfNet}% of a month’s net pay, taken back from your payslips`,
  }
  return <AskList refusals={refusals} says={says} onPick={onPick} />
}

function AskStep({ kind, day, onBack }: { kind: AskKind; day: Date | undefined; onBack: () => void }) {
  const { me } = useSession()
  const staff = useStaff()
  const clock = useTimeclock()
  const refusals = useRefusals()
  const decider = managerOf(me)?.n ?? null
  const owner = staff.find((s) => s.r === OWNER_ROLE && s.active !== false && s.id !== me.id)?.n ?? null
  const done = useSent()
  const sent = (no: string | null) => {
    if (!no) done()
    return no
  }
  const mark = clock.markOf(me.id)
  const today = seedToday()
  const { facts } = useSeedDayFacts(me, [monthBefore(today), today.slice(0, 7)])
  const lastWorked = facts.filter((f) => f.day < today && f.firstIn !== null).at(-1)?.day
  const recorded = (d: Date) => {
    const f = facts.find((x) => x.day === iso(d))
    return f ? punchText(f) : null
  }
  return (
    <Refusable refused={refusals[kind]} onBack={onBack}>
      {kind === 'leave' ? (
        <LeaveForm personId={me.id} startOn={day ? iso(day) : undefined} cancelLabel="Back" sendLabel={decider ? `Send to ${decider}` : 'Send'} onSent={done} onCancel={onBack} />
      ) : kind === 'fix' ? (
        <CorrectionForm day={day ?? (lastWorked ? dayDate(lastWorked) : toIst(now()))} decider={decider} recorded={recorded} cancelLabel="Back" onCancel={onBack} onSubmit={(d, ask, place) => sent(requestCorrection(me, me.id, d, ask, place))} />
      ) : kind === 'ot' ? (
        <OvertimeForm
          workedMins={mark?.out ? worked(mark) - (mark.breakMins ?? 0) : 0}
          decider={decider}
          cancelLabel="Back"
          onCancel={onBack}
          onSubmit={(date, minutes, why) => sent(clock.claimOvertime(me.id, date, minutes, why))}
        />
      ) : kind === 'swap' ? (
        <SwapForm from={me.id} peers={peersOf(staff, me)} decider={decider} cancelLabel="Back" onCancel={onBack} onSubmit={(to, date, why) => sent(clock.requestSwap(me.id, to, date, why))} />
      ) : (
        <LoanAskForm kind="advance" cancelLabel="Back" sendLabel={owner ? `Send to ${owner}` : 'Send'} onDone={() => done()} onCancel={onBack} />
      )}
    </Refusable>
  )
}

export const useAskFor = (): ((kind?: AskKind, day?: Date) => void) => useAskModal(AskMenu, AskStep)
