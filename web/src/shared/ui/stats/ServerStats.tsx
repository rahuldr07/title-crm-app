import { useAttendanceBook } from '@/domain/attendance/attendanceBook'
import { istToday, useDays } from '@/domain/attendance/useAttendanceServer'
import { monthRange } from '@/domain/attendance/attendance.map'
import { useLeaveDays } from '@/domain/leave/useLeaveServer'
import { timeSummary } from '@/domain/orders/desk'
import { useTimeWorked } from '@/domain/orders/useDesk'
import { monthLabel, monthStats, outputFromTime } from '@/domain/stats/personStats'
import { serverDayFacts } from '@/domain/stats/statsServer'
import { denied } from '@/domain/auth/capWords'
import { useSlaBook } from '@/domain/sla/slaBook'
import { refusalOf } from '@/shared/lib/errors'
import { zoneLabel } from '@/shared/lib/ist'
import { Banner } from '@/shared/ui/Banner'
import { Note } from '@/shared/ui/Layout'
import { OutputCard, StatsView } from '@/shared/ui/stats/StatsView'
import { StatsSkeleton } from '@/shared/ui/stats/StatsSkeleton'

function ServerOutput({ accountId, first, last }: { accountId: string | null; first: string; last: string }) {
  const time = useTimeWorked({ since: first, until: last, ...(accountId ? { person_id: accountId } : {}) })
  if (!accountId) return <Note margin={0}>This person has no sign-in account yet, so there is no timed work to show.</Note>
  return <OutputCard pending={time.isPending} failed={time.isError} output={time.data ? outputFromTime(timeSummary(time.data, accountId)) : null} />
}

export function useServerMonth(personId: string | undefined, month: string) {
  const book = useAttendanceBook()
  const sla = useSlaBook()
  const today = istToday()
  const { first, last } = monthRange(`${month}-01`)
  const days = useDays(first, last, !!personId, personId)
  const leave = useLeaveDays(first, last, !!personId, personId ?? '')
  if (!personId || days.isPending || leave.isPending || days.isError || !days.data) return { days, leave, first, last, today, stats: null }
  const holidays = Object.fromEntries(sla.holidays.filter((h) => h.calendar === 'staff').map((h) => [h.day, h.name]))
  const facts = serverDayFacts({ days: days.data, leave: leave.data ?? [], shifts: book.shifts, today, holidays })
  const mine = book.overtime.filter((o) => o.staff_member_id === personId && o.work_on.startsWith(month))
  const sum = (decision: 'approved' | null) => mine.filter((o) => o.decision === decision).reduce((a, o) => a + o.minutes, 0)
  const grace = book.settings?.late_grace_minutes ?? 0
  return { days, leave, first, last, today, stats: monthStats(facts, today, { approved: sum('approved'), pending: sum(null) }, grace) }
}

export function ServerStats({ personId, accountId, month }: { personId: string; accountId: string | null; month: string }) {
  const { days, leave, first, last, today, stats } = useServerMonth(personId, month)
  if (days.isPending || leave.isPending) return <StatsSkeleton />
  if (days.isError || !stats) {
    const refused = refusalOf(days.error)
    return refused ? (
      <Banner tone="warning" title="You cannot read this month" top={16}>
        {denied('Reading another person’s month', 'attendance.view', 'the server has not given it to your account')}
      </Banner>
    ) : (
      <Banner tone="danger" title="This month could not be read from the server" top={16}>
        Reload to try again.
      </Banner>
    )
  }
  return (
    <>
      {leave.isError ? (
        <Banner tone="warning" title="Leave marks could not be read">
          Days on leave may show as absent until you reload.
        </Banner>
      ) : null}
      <StatsView stats={stats} zone={zoneLabel()} label={monthLabel(month)} output={<ServerOutput accountId={accountId} first={first} last={last > today ? today : last} />} />
    </>
  )
}
