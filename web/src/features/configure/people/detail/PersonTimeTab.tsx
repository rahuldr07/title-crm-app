import type { Person } from '@/data/types'
import { useApprovals } from '@/domain/approvals/useApprovals'
import { useAttendanceBook } from '@/domain/attendance/attendanceBook'
import { useLedger } from '@/domain/attendance/timeclock'
import { useTimeRules } from '@/domain/attendance/timeRules'
import { istToday, useDays, useLate } from '@/domain/attendance/useAttendanceServer'
import { leaveRefusal, useLeaveBook } from '@/domain/leave/leaveBook'
import { setLeaveRate, useLeave, useLeavePolicy, useLeaveRates } from '@/domain/leave/leaveStore'
import { useBalancesOf, useLeaveWrites } from '@/domain/leave/useLeaveServer'
import { refusal } from '@/domain/auth/permissions'
import { useSession } from '@/domain/auth/SessionProvider'
import { useOvertime } from '@/domain/payroll/overtime'
import { useGo } from '@/shared/hooks/useGo'
import { now } from '@/shared/lib/clock'
import { addDays } from '@/shared/lib/ist'
import { Banner } from '@/shared/ui/Banner'
import { Btn } from '@/shared/ui/Button'
import { Card, CardBody, CardHead } from '@/shared/ui/Card'
import { Chip } from '@/shared/ui/Chip'
import { KeyValues } from '@/shared/ui/DetailList'
import { Kpi, Kpis } from '@/shared/ui/Kpi'
import { Note } from '@/shared/ui/Layout'
import { SkeletonLines } from '@/shared/ui/Skeleton'
import { useUi } from '@/shared/ui/UiProvider'
import { refusalOf } from '@/shared/lib/errors'
import { SectionHead } from '@/shared/ui/PageHead'
import { StatsPanel } from '@/shared/ui/stats/PersonStats'
import { LeaveRateCard } from './LeaveRateCard'
import { seedPersonTime, serverPersonTime, type PersonTime } from './personTime'

function useServerTime(person: Person, on: boolean): PersonTime | null {
  const today = istToday()
  const monthStart = `${today.slice(0, 7)}-01`
  const monday = addDays(today, -6)
  const first = monday < monthStart ? monday : monthStart
  const days = useDays(first, today, on, person.id)
  const late = useLate(monthStart, today, on)
  const attendance = useAttendanceBook()
  const leave = useLeaveBook()
  if (!on || !days.data) return null
  return serverPersonTime(person.id, {
    days: days.data,
    lates: (late.data ?? []).filter((x) => x.staff_member_id === person.id && !x.waived).length,
    grace: attendance.settings?.late_grace_minutes ?? null,
    overtime: attendance.overtime,
    balances: leave.balances,
    requests: leave.requests,
    today,
  })
}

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

export function PersonTimeTab({ person }: { person: Person }) {
  const go = useGo()
  const server = useAttendanceBook().server
  useLedger()
  useOvertime()
  useLeave()
  useTimeRules()
  const fromServer = useServerTime(person, server)
  const time = server ? fromServer : seedPersonTime(person, now())
  const waiting = useApprovals().waiting.find((r) => r.whoId === person.id)
  const first = person.n.split(' ')[0] ?? person.n

  return (
    <>
      {time ? (
        <Kpis style={{ marginTop: 16 }}>
          {time.figures.map((f) => (
            <Kpi key={f.title} title={f.title} value={f.value} detail={f.detail} />
          ))}
        </Kpis>
      ) : (
        <Note top={16}>Reading {first}’s month from the server.</Note>
      )}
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
      {time ? (
        <div className="mt-4 grid items-start gap-(--stack) min-[1081px]:grid-cols-2">
          <Card>
            <CardHead title="This week" actions={<span className="text-13">Times in IST</span>} />
            <CardBody>
            {time.week.length ? (
              <KeyValues
                rows={time.week.map((d) => [
                  d.day,
                  <span className="inline-flex flex-wrap items-center gap-2">
                    {d.flag ? <Chip kind="r">{d.flag}</Chip> : null}
                    <span className="tabular-nums">{d.line}</span>
                  </span>,
                ])}
              />
            ) : (
              <Note margin={0}>No check-ins recorded this week.</Note>
            )}
            </CardBody>
          </Card>
          {time.leaveLeft ? (
            <Card>
              <CardHead title="Leave left this year" />
              <CardBody>
                <KeyValues rows={time.leaveLeft.map(([type, left]) => [type, <b className="tabular-nums">{left}</b>])} />
              </CardBody>
            </Card>
          ) : null}
        </div>
      ) : null}
      <SectionHead>Stats</SectionHead>
      <StatsPanel personId={person.id} />
      <div className="mt-4 max-w-xl">
        <RateCard person={person} server={server} />
      </div>
    </>
  )
}
