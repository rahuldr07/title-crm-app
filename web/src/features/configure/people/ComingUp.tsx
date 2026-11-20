import { PAYMONTHS } from '@/data/hrms'
import { HOLIDAYS } from '@/data/people'
import type { Person } from '@/data/types'
import { useAttendanceBook } from '@/domain/attendance/attendanceBook'
import { useTimeclock } from '@/domain/attendance/TimeclockProvider'
import { istToday } from '@/domain/attendance/useAttendanceServer'
import { useLeaveBook } from '@/domain/leave/leaveBook'
import { useLeave } from '@/domain/leave/leaveStore'
import { usePayrollBook } from '@/domain/payroll/payrollBook'
import { monthName } from '@/domain/payroll/payroll.map'
import { useRuns } from '@/domain/payroll/payruns'
import { useSlaBook } from '@/domain/sla/slaBook'
import { fmtUsDate, iso, parseUsDate } from '@/shared/lib/format'
import { dayLabel } from '@/shared/lib/ist'
import { seedToday } from '@/shared/hooks/useDayFacts'
import { Card, CardHead } from '@/shared/ui/Card'
import { Note } from '@/shared/ui/Layout'
import { List, ListItem } from '@/shared/ui/List'
import { seedLeaveLeft, serverLeaveLeft } from './detail/personTime'
import { comingRows, type ComingRow } from './profileHub'

function ComingCard({ rows }: { rows: ComingRow[] }) {
  return (
    <Card>
      <CardHead title="Coming up" />
      <List bare>
        {rows.map((r) => (
          <ListItem key={r.label} title={r.value} detail={r.label} href={r.to} wrap />
        ))}
      </List>
      <Note top={0} className="px-(--cp) pb-(--cp)">
        Each opens the page behind it.
      </Note>
    </Card>
  )
}

function SeedComingUp({ person }: { person: Person }) {
  const leave = useLeave()
  const clock = useTimeclock()
  const runs = useRuns()
  const today = seedToday()
  const next = HOLIDAYS.filter((h) => !h.opt && iso(parseUsDate(h.d)) >= today).sort((a, b) => +parseUsDate(a.d) - +parseUsDate(b.d))[0]
  const mine = <T extends { st: string }>(list: readonly T[], own: (x: T) => boolean) => list.filter((x) => own(x) && x.st === 'pending').length
  const waiting =
    mine(leave, (l) => l.who === person.id) + mine(clock.corrections, (c) => c.who === person.id) + mine(clock.swaps, (s) => s.from === person.id) + mine(clock.overtime, (o) => o.who === person.id)
  const slip = PAYMONTHS.filter((m) => runs[m]?.published).at(-1)
  return (
    <ComingCard
      rows={comingRows({
        left: seedLeaveLeft(person),
        holiday: next ? `${fmtUsDate(next.d)} · ${next.n}` : null,
        waiting,
        payslip: person.ctc ? (slip ?? null) : undefined,
      })}
    />
  )
}

function ServerComingUp() {
  const leave = useLeaveBook()
  const attendance = useAttendanceBook()
  const sla = useSlaBook()
  const pay = usePayrollBook()
  const today = istToday()
  const me = attendance.today?.day.staff_member_id
  const next = sla.holidays.filter((h) => h.calendar === 'staff' && h.day >= today).sort((a, b) => a.day.localeCompare(b.day))[0]
  const waiting =
    leave.requests.filter((r) => r.staff_member_id === me && r.status === 'waiting').length +
    attendance.corrections.filter((c) => c.staff_member_id === me && c.decision === null).length +
    attendance.overtime.filter((o) => o.staff_member_id === me && o.decision === null).length +
    attendance.swaps.filter((w) => w.requester_staff_member_id === me && w.decision === null).length
  const slip = pay.mine[0]
  if (!leave.server && !pay.server) return null
  return (
    <ComingCard
      rows={comingRows({
        left: leave.balances ? serverLeaveLeft(leave.balances) : null,
        holiday: next ? `${dayLabel(next.day)} · ${next.name}` : null,
        waiting: leave.server && me ? waiting : null,
        payslip: pay.server ? (slip ? monthName(slip.month) : null) : undefined,
      })}
    />
  )
}

export function ComingUp({ person, server }: { person: Person | undefined; server: boolean }) {
  if (server) return <ServerComingUp />
  return person ? <SeedComingUp person={person} /> : null
}
