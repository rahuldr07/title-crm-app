import type { Person } from '@/data/types'
import { useApprovals } from '@/domain/approvals/useApprovals'
import { useAttendanceBook } from '@/domain/attendance/attendanceBook'
import { useLedger } from '@/domain/attendance/timeclock'
import { useTimeRules } from '@/domain/attendance/timeRules'
import { leaveRefusal, useLeaveBook } from '@/domain/leave/leaveBook'
import { setLeaveRate, useLeave, useLeavePolicy, useLeaveRates } from '@/domain/leave/leaveStore'
import { useBalancesOf, useLeaveWrites } from '@/domain/leave/useLeaveServer'
import { refusal } from '@/domain/auth/permissions'
import { useSession } from '@/domain/auth/SessionProvider'
import { useOvertime } from '@/domain/payroll/overtime'
import { useGo } from '@/shared/hooks/useGo'
import { Banner } from '@/shared/ui/Banner'
import { Btn } from '@/shared/ui/Button'
import { Card, CardBody, CardHead } from '@/shared/ui/Card'
import { KeyValues } from '@/shared/ui/DetailList'
import { Note } from '@/shared/ui/Layout'
import { SkeletonLines } from '@/shared/ui/Skeleton'
import { useUi } from '@/shared/ui/UiProvider'
import { refusalOf } from '@/shared/lib/errors'
import { StatsPanel } from '@/shared/ui/stats/PersonStats'
import { LeaveRateCard } from './LeaveRateCard'
import { seedLeaveLeft, serverLeaveLeft } from './personTime'

function RateCard({ person, server }: { person: Person; server: boolean }) {
  const { me } = useSession()
  const book = useLeaveBook()
  const writes = useLeaveWrites()
  const policy = useLeavePolicy()
  const rates = useLeaveRates()
  const theirs = useBalancesOf(person.id, server)
  const first = person.n.split(' ')[0] ?? person.n
  const { toast } = useUi()
  const saved = (error: string | null) => {
    if (!error) toast({ title: 'Leave days per month saved', rec: person.n })
    return error
  }
  if (!server) {
    const own = rates[person.id] ?? null
    return (
      <LeaveRateCard
        key={`${person.id}:${own}`}
        name={first}
        fallback={policy.daysPerMonth}
        override={own}
        refused={refusal(me, 'people', 'Setting leave days per month')}
        save={(n) => Promise.resolve(saved(setLeaveRate(me, person.id, n)))}
      />
    )
  }
  if (theirs.isPending)
    return (
      <Card padded>
        <SkeletonLines lines={4} />
      </Card>
    )
  if (!theirs.data)
    return (
      <Card>
        <CardHead title="Leave days per month" />
        <CardBody>
          <Note margin={0}>{refusalOf(theirs.error) ?? 'Leave days per month could not be read from the server. Reload to try again.'}</Note>
        </CardBody>
      </Card>
    )
  const b = theirs.data
  const own = b.days_per_month_override === null ? null : Number(b.days_per_month_override)
  const fallback = book.policy ? Number(book.policy.days_per_month) : own === null ? Number(b.days_per_month) : null
  return (
    <LeaveRateCard
      key={`${person.id}:${own}`}
      name={first}
      fallback={fallback}
      override={own}
      refused={leaveRefusal(book, 'Setting leave days per month', 'manage')}
      save={(n) => writes.allowance(person.id, n === null ? null : String(n)).then((o) => saved(o.error))}
    />
  )
}

function LeaveLeft({ person, server }: { person: Person; server: boolean }) {
  const theirs = useBalancesOf(person.id, server)
  const rows = server ? (theirs.data ? serverLeaveLeft(theirs.data) : null) : seedLeaveLeft(person)
  if (!rows) return null
  return (
    <Card>
      <CardHead title="Leave left this year" />
      <CardBody>
        <KeyValues rows={rows.map(([type, left]) => [type, <b className="tabular-nums">{left}</b>])} />
      </CardBody>
    </Card>
  )
}

export function PersonTimeTab({ person }: { person: Person }) {
  const go = useGo()
  const server = useAttendanceBook().server
  useLedger()
  useOvertime()
  useLeave()
  useTimeRules()
  const waiting = useApprovals().waiting.find((r) => r.whoId === person.id)
  const first = person.n.split(' ')[0] ?? person.n

  return (
    <>
      {waiting ? (
        <Banner
          tone="info"
          top={16}
          title={`${first} has a ${waiting.label.toLowerCase()} request waiting for you`}
          below={[waiting.fact, ...waiting.flags].join(' · ')}
          action={
            <Btn variant="outline" size="sm" onClick={() => go({ to: '/approvals', search: { kind: waiting.kind } })}>
              Open in Approvals
            </Btn>
          }
        />
      ) : null}
      <StatsPanel personId={person.id} />
      <div className="mt-4 grid items-stretch gap-(--stack) min-[1081px]:grid-cols-2">
        <LeaveLeft person={person} server={server} />
        <RateCard person={person} server={server} />
      </div>
    </>
  )
}
