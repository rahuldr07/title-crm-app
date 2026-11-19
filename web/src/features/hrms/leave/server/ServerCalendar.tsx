import { useSearch } from '@tanstack/react-router'
import { useGo } from '@/shared/hooks/useGo'
import { Banner } from '@/shared/ui/Banner'
import { Btn } from '@/shared/ui/Button'
import { Card, CardBody, CardHead, Label } from '@/shared/ui/Card'
import { List, ListItem } from '@/shared/ui/List'
import { Zone } from '@/shared/ui/Zone'
import { MonthCalendar, type CalCell } from '@/features/hrms/leave/MonthCalendar'
import { Chip } from '@/shared/ui/Chip'
import { Avatar } from '@/shared/ui/Avatar'
import { PageHead } from '@/shared/ui/PageHead'
import { Note } from '@/shared/ui/Layout'
import { useUi } from '@/shared/ui/UiProvider'
import { wallNow } from '@/shared/lib/clock'
import { dayDate, dayLabel, istDay } from '@/shared/lib/ist'
import { useLeaveBook } from '@/domain/leave/leaveBook'
import { useLeaveCalendar } from '@/domain/leave/useLeaveServer'
import { dayMap, daysText, monthGrid, spanText, stepMonth } from '@/domain/leave/leave.map'
import { ApplyForm } from './ApplyForm'

const WEEKDAY_FULL = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const MONTH = new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric' })

const shortName = (n: string) => {
  const [first, ...rest] = n.split(' ')
  const last = rest[rest.length - 1]
  return last ? `${first} ${last[0]}` : (first ?? '')
}

export function ServerCalendar() {
  const navigate = useGo()
  const book = useLeaveBook()
  const { openModal, closeModal, toast } = useUi()
  const { d } = useSearch({ from: '/me/time' })
  const today = istDay(wallNow())
  const selected = d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : today
  const first = `${selected.slice(0, 8)}01`
  const grid = monthGrid(first)
  const from = grid[0] ?? first
  const to = grid[grid.length - 1] ?? first
  const cal = useLeaveCalendar(from, to, book.caps.request)
  const select = (day: string) => navigate({ to: '/me/time', search: { part: 'calendar', d: day }, replace: true })
  const mine = book.balances?.staff_member_id

  const apply = (start?: string) =>
    openModal({
      title: 'Apply for leave',
      body: (
        <ApplyForm
          {...(start ? { start } : {})}
          onDone={(m) => {
            closeModal()
            toast(m)
          }}
          onCancel={closeModal}
        />
      ),
    })

  if (cal.isPending) {
    return (
      <>
        <PageHead band parent={{ to: '/me/time', search: { part: 'leave' }, label: 'Leave' }} title="Leave calendar" />
        <Note>Loading the calendar.</Note>
      </>
    )
  }
  if (cal.isError || !cal.data) {
    return (
      <>
        <PageHead band parent={{ to: '/me/time', search: { part: 'leave' }, label: 'Leave' }} title="Leave calendar" />
        <Banner tone="danger" title="The calendar could not be read from the server">
          Reload to try again.
        </Banner>
      </>
    )
  }

  const by = dayMap(cal.data)
  const holidays = new Set(cal.data.holidays)
  const approved = cal.data.entries.filter((e) => e.status === 'approved')
  const there = by.get(selected) ?? []
  const upcoming = approved.filter((e) => e.starts_on > today).slice(0, 6)
  const mineThatDay = there.some((e) => e.staff_member_id === mine)
  const picked = dayDate(selected)

  const cells: CalCell[] = grid.map((day) => {
    const off = by.get(day) ?? []
    const wd = dayDate(day).getDay()
    const names = [...new Set(off.map((e) => shortName(e.full_name)))]
    return {
      key: day,
      n: Number(day.slice(8)),
      out: day.slice(0, 7) !== first.slice(0, 7),
      off: wd === 0 || wd === 6,
      today: day === today,
      selected: day === selected,
      label: `${dayLabel(day)} — ${off.length ? `${off.length} on leave` : 'nobody on leave'}${holidays.has(day) ? ', holiday' : ''}`,
      holiday: holidays.has(day) ? 'Holiday' : undefined,
      text: names.length === 1 ? names[0] : names.length === 2 ? `${names[0]} +1` : `${names.length} people`,
      dots: off.slice(0, 5).map((e) => ({ key: e.request_id, colour: 'var(--primary)' })),
    }
  })

  return (
    <>
      <PageHead
        band
        parent={{ to: '/me/time', search: { part: 'leave' }, label: 'Leave' }}
        title="Leave calendar"
        sub={book.caps.view ? `Who is off, across the company · ${approved.length} approved this view` : `Your approved leave · ${approved.length}`}
        actions={<Btn onClick={() => apply()}>Apply for leave</Btn>}
      />
      <div className="grid items-start gap-5 min-[1081px]:grid-cols-[minmax(0,1fr)_380px]">
        <Card padded>
          <div className="mb-3.5 flex items-center gap-2">
            <Btn variant="outline" size="sm" aria-label="Previous month" onClick={() => select(stepMonth(first, -1))}>
              ‹
            </Btn>
            <b className="text-base">{MONTH.format(dayDate(first))}</b>
            <Btn variant="outline" size="sm" aria-label="Next month" onClick={() => select(stepMonth(first, 1))}>
              ›
            </Btn>
            {first === `${today.slice(0, 8)}01` ? null : (
              <Btn variant="outline" size="sm" onClick={() => select(today)}>
                Today
              </Btn>
            )}
          </div>
          <MonthCalendar cells={cells} onPick={select} />
          <Note top={12}>
            Approved leave only. A request still waiting on a decision is not leave yet. Dates are India dates <Zone z="IST" />.
          </Note>
        </Card>
        <div className="grid gap-5">
          <Card padded>
            <Label>
              {WEEKDAY_FULL[picked.getDay()]} {dayLabel(selected)} <Zone z="IST" />
            </Label>
            {holidays.has(selected) ? <Chip kind="n">Holiday</Chip> : null}
            {there.length ? (
              <List bare>
                {there.map((e) => (
                  <ListItem
                    key={e.request_id}
                    icon={<Avatar name={e.full_name} />}
                    title={`${e.full_name}${e.staff_member_id === mine ? ' · you' : ''}`}
                    detail={`${e.type_name} · ${daysText(e.days)} day${Number(e.days) === 1 ? '' : 's'}`}
                  />
                ))}
              </List>
            ) : (
              <Note>Nobody is off.</Note>
            )}
            {mineThatDay ? null : (
              <div className="mt-3">
                <Btn size="sm" onClick={() => apply(selected)}>
                  Apply for this date
                </Btn>
              </div>
            )}
          </Card>
          <Card>
            <CardHead
              title="Upcoming leave"
              actions={
                <Btn variant="outline" size="sm" onClick={() => navigate({ to: '/me/time', search: { part: 'leave' } })}>
                  All requests →
                </Btn>
              }
            />
            {upcoming.length ? (
              <List bare>
                {upcoming.map((e) => (
                  <ListItem
                    key={e.request_id}
                    icon={<Avatar name={e.full_name} />}
                    title={e.full_name}
                    detail={spanText(e)}
                    right={<Chip kind="b">{e.type_name}</Chip>}
                    onClick={() => select(e.starts_on)}
                  />
                ))}
              </List>
            ) : (
              <CardBody>
                <Note>Nothing approved ahead of today.</Note>
              </CardBody>
            )}
          </Card>
        </div>
      </div>
    </>
  )
}
