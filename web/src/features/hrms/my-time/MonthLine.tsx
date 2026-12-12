import type { Person } from '@/data/types'
import { useAttendanceBook } from '@/domain/attendance/attendanceBook'
import { istToday } from '@/domain/attendance/useAttendanceServer'
import { monthLabel, monthLine, monthStats } from '@/domain/stats/personStats'
import { useGo } from '@/shared/hooks/useGo'
import { seedToday, useSeedDayFacts } from '@/shared/hooks/useDayFacts'
import { LinkButton } from '@/shared/ui/Button'
import { Card } from '@/shared/ui/Card'
import { useServerMonth } from '@/shared/ui/stats/ServerStats'
import { useVariant } from '@/shared/lib/appearance'

function Line({ month, line }: { month: string; line: string }) {
  const go = useGo()
  const reference = useVariant() === 'reference'
  return (
    <Card padded top={24}>
      <p className="m-0 flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <b className="font-semibold">{reference ? 'Attendance this month' : `${monthLabel(month)} so far`}</b>
        <span className="min-w-0 flex-1 basis-64">{reference ? `${monthLabel(month)}: ${line}` : line}</span>
        <LinkButton onClick={() => go({ to: '/me/time', search: { part: 'stats' } })}>{reference ? 'See attendance' : 'See Stats ›'}</LinkButton>
      </p>
    </Card>
  )
}

export function SeedMonthLine({ me }: { me: Person }) {
  const today = seedToday()
  const month = today.slice(0, 7)
  const { facts, grace } = useSeedDayFacts(me, [month])
  return <Line month={month} line={monthLine(monthStats(facts, today, { approved: 0, pending: 0 }, grace).counts)} />
}

export function ServerMonthLine() {
  const book = useAttendanceBook()
  const month = istToday().slice(0, 7)
  const { stats, days } = useServerMonth(book.today?.day.staff_member_id, month)
  if (!stats) return days.isError ? <Line month={month} line="Your month could not be read from the server. Reload to try again." /> : null
  return <Line month={month} line={monthLine(stats.counts)} />
}
