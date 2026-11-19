import { useStageName } from '@/domain/company/naming'
import { Btn } from '@/shared/ui/Button'
import { useLeavePolicy } from '@/domain/leave/leaveStore'
import { CLASHRULES } from '@/domain/leave/leave'
import { whoName } from '@/domain/people/roster'
import { fmtDate } from '@/shared/lib/format'
import type { Leave } from '@/data/types'
import { Banner } from '@/shared/ui/Banner'

export function LeaveAlerts({
  mine,
  risky,
  approvedSoon,
  waitingOnMe,
  others,
  onPolicy,
}: {
  mine: boolean
  risky: Leave[]
  approvedSoon: { l: Leave }[]
  waitingOnMe: Leave[]
  others: number
  onPolicy: (() => void) | undefined
}) {
  const policy = useLeavePolicy()
  const stageName = useStageName()
  return (
    <>
      {!mine && (risky.length || approvedSoon.length) ? (
        <Banner tone="danger" className="mt-3.5" title={<>{risky.length + approvedSoon.length} thing
              {risky.length + approvedSoon.length === 1 ? '' : 's'} would leave a department below cover</>} action={onPolicy ? <Btn variant="outline" size="sm" onClick={onPolicy}>
              The policy
            </Btn> : undefined}>{risky.length ? (
              <>
                <b>{risky.length} waiting on a decision:</b>{' '}
                {risky.map((l) => `${whoName(l.who)} — ${stageName(l.clash?.dep ?? '')} down to ${l.clash?.left}`).join(' · ')}.
              </>
            ) : null}
            {approvedSoon.length ? (
              <>
                <br />
                <b>{approvedSoon.length} already approved:</b>{' '}
                {approvedSoon.map((x) => `${whoName(x.l.who)} from ${fmtDate(x.l.from)}`).join(' · ')}.
                Worth arranging cover now rather than on the day.
              </>
            ) : null}
            <div className="mt-1 text-13">
              The policy asks for at least {policy.minCover} working per department, and is set to “
              {(CLASHRULES[policy.clashRule]?.[0] ?? policy.clashRule).toLowerCase()}”.
            </div></Banner>
      ) : null}

      {!mine && waitingOnMe.length && others > 0 ? (
        <Banner tone="warning" className="mt-3.5" title={<>{waitingOnMe.length} request{waitingOnMe.length === 1 ? '' : 's'}{' '}
              {waitingOnMe.length === 1 ? 'is' : 'are'} yours to decide</>}>The other {others} waiting {others === 1 ? 'belongs' : 'belong'} to another approver.
            They are shown so you can see who else is away.</Banner>
      ) : null}
    </>
  )
}
