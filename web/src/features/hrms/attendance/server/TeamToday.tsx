import { Banner } from '@/shared/ui/Banner'
import { Btn } from '@/shared/ui/Button'
import { useGo } from '@/shared/hooks/useGo'
import { Chip } from '@/shared/ui/Chip'
import { Kpi, Kpis } from '@/shared/ui/Kpi'
import { List, ListItem } from '@/shared/ui/List'
import { Note } from '@/shared/ui/Layout'
import { SectionHead } from '@/shared/ui/PageHead'
import { useVariant } from '@/shared/lib/appearance'
import { useStaff } from '@/domain/people/roster'
import { useAttendanceBook } from '@/domain/attendance/attendanceBook'
import { istToday, useDays } from '@/domain/attendance/useAttendanceServer'
import { DAY_STATUS, dayLine, toDecide } from '@/domain/attendance/attendance.map'

export function TeamToday() {
  const reference = useVariant() === 'reference'
  const book = useAttendanceBook()
  const staff = useStaff()
  const day = istToday()
  const days = useDays(day, day, book.caps.view)
  const names = new Map(staff.map((p) => [p.id, p.n]))
  const waiting = toDecide(book.corrections, book.overtime, book.swaps)
  const go = useGo()

  if (!book.caps.view) return <Note>The team view is for people who can see attendance. Your own day is on My time.</Note>
  if (days.isPending) return <Note>Loading the team.</Note>
  if (days.isError) {
    return (
      <Banner tone="danger" title="The team could not be read from the server">
        Reload to try again.
      </Banner>
    )
  }
  const inNow = days.data.filter((d) => d.status === 'in_progress').length
  const flagged = days.data.filter((d) => d.flagged).length
  const home = days.data.filter((d) => d.location === 'home' && (d.status === 'in_progress' || d.status === 'present')).length
  return (
    <>
      {waiting ? (
        <Banner
          tone="info"
          title={reference ? `${waiting} available time request${waiting === 1 ? '' : 's'} in Approvals` : `${waiting} waiting in Approvals`}
          action={
            <Btn variant="outline" size="sm" onClick={() => go({ to: '/approvals' })}>
              Open Approvals
            </Btn>
          }
          bottom={16}
        >
          Corrections, overtime and swaps are decided there.
        </Banner>
      ) : null}
      <Kpis>
        <Kpi title="Working now" value={inNow} valueTone="ok" detail={`of ${days.data.length} on the team`} />
        <Kpi title="Working from home" value={home} detail={`of ${days.data.length} on the team`} />
        <Kpi title="Flagged punches" value={flagged} detail="outside a site or no location" />
      </Kpis>
      <SectionHead>{reference ? 'Today’s staff attendance' : 'Who is in today'}</SectionHead>
      <List>
        {days.data.map((d) => {
          const [label, kind] = DAY_STATUS[d.status]
          return (
            <ListItem
              key={d.staff_member_id}
              title={names.get(d.staff_member_id) ?? 'A teammate'}
              detail={`${d.shift_name ?? 'No shift today'} · ${dayLine(d)}${d.holiday ? ' · holiday' : ''}`}
              right={
                <span className="inline-flex flex-wrap items-center justify-end gap-2">
                  {d.location === 'home' && (d.status === 'in_progress' || d.status === 'present') ? <Chip kind="b">Home</Chip> : null}
                  <Chip kind={kind}>{label}</Chip>
                </span>
              }
            />
          )
        })}
      </List>
    </>
  )
}
