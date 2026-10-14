import { Banner } from '@/shared/ui/Banner'
import { Card } from '@/shared/ui/Card'
import { Chip } from '@/shared/ui/Chip'
import { Kpi, Kpis } from '@/shared/ui/Kpi'
import { Rows, Row } from '@/shared/ui/DetailList'
import { Note } from '@/shared/ui/Layout'
import { SectionHead } from '@/shared/ui/PageHead'
import { useStaff } from '@/domain/people/roster'
import { useAttendanceBook } from '@/domain/attendance/attendanceBook'
import { istToday, useDays } from '@/domain/attendance/useAttendanceServer'
import { DAY_STATUS, dayLine, toDecide } from '@/domain/attendance/attendance.map'

export function TeamToday() {
  const book = useAttendanceBook()
  const staff = useStaff()
  const day = istToday()
  const days = useDays(day, day, book.caps.view)
  const names = new Map(staff.map((p) => [p.id, p.n]))
  const waiting = toDecide(book.corrections, book.overtime, book.swaps)

  if (!book.caps.view) return <Note>The team view needs the “attendance.view” capability. Your own day is above.</Note>
  if (days.isPending) return <Note>Loading the team.</Note>
  if (days.isError) {
    return (
      <Banner kind="d" icon="⚑" title="The team could not be read from the server">
        Reload to try again.
      </Banner>
    )
  }
  const inNow = days.data.filter((d) => d.status === 'in_progress').length
  const flagged = days.data.filter((d) => d.flagged).length
  return (
    <>
      <Kpis>
        <Kpi title="Working now" value={<span className="ok">{inNow}</span>} detail={`of ${days.data.length} on the team`} />
        <Kpi title="Waiting on you" value={<span className={waiting ? 'bad' : 'ok'}>{waiting}</span>} tone={waiting ? 'alert' : undefined} detail="corrections, overtime and swaps you can decide" />
        <Kpi title="Flagged punches" value={flagged} detail="outside a site or no location" />
      </Kpis>
      <SectionHead>Today — who is in</SectionHead>
      <Card>
        <Rows bare>
          {days.data.map((d) => {
            const [label, kind] = DAY_STATUS[d.status]
            return (
              <Row
                key={d.staff_member_id}
                title={names.get(d.staff_member_id) ?? 'A teammate'}
                detail={`${d.shift_name ?? 'No shift today'} · ${dayLine(d)}${d.holiday ? ' · holiday' : ''}`}
                right={<Chip kind={kind}>{label}</Chip>}
              />
            )
          })}
        </Rows>
      </Card>
    </>
  )
}
