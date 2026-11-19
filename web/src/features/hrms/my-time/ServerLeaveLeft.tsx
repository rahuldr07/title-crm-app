import { useState } from 'react'
import { Card, CardBody, CardHead } from '@/shared/ui/Card'
import { Note } from '@/shared/ui/Layout'
import { List, ListItem } from '@/shared/ui/List'
import { MonthCalendar } from '@/shared/ui/MonthCalendar'
import { Zone } from '@/shared/ui/Zone'
import { wallNow } from '@/shared/lib/clock'
import { istDay } from '@/shared/lib/ist'
import { monthRange } from '@/domain/attendance/attendance.map'
import { balanceDetail, calendarCells, dayMap, daysText, monthGrid } from '@/domain/leave/leave.map'
import { useLeaveBook } from '@/domain/leave/leaveBook'
import { useLeaveCalendar } from '@/domain/leave/useLeaveServer'

export function ServerLeaveLeft() {
  const book = useLeaveBook()
  const today = istDay(wallNow())
  const [picked, setPicked] = useState(today)
  const { first, label } = monthRange(today)
  const grid = monthGrid(first)
  const cal = useLeaveCalendar(grid[0] ?? first, grid[grid.length - 1] ?? first, book.caps.request)
  const cells = cal.data ? calendarCells({ grid, first, today, selected: picked, by: dayMap(cal.data), holidays: new Set(cal.data.holidays) }) : []
  const list = book.balances?.balances ?? []
  return (
    <>
      <Card>
        <CardHead title="Leave left this year" />
        {list.length ? (
          <List bare>
            {list.map((b) => (
              <ListItem key={b.leave_type_id} wrap title={b.name} detail={balanceDetail(b)} right={<b className="tabular-nums">{`${daysText(b.left)} day${Number(b.left) === 1 ? '' : 's'}`}</b>} />
            ))}
          </List>
        ) : (
          <CardBody>
            <Note>
              {book.unread.includes('balances')
                ? 'Your balances could not be read from the server.'
                : book.noRecord
                  ? 'Your account has no staff record, so there are no balances.'
                  : 'No kind of leave with a yearly quota is set up, so there are no balances yet.'}
            </Note>
          </CardBody>
        )}
      </Card>
      <Card>
        <CardHead title={book.caps.view ? `${label}, who is off` : `${label}, your leave`} />
        <CardBody>
          {cal.isError ? (
            <Note>The calendar could not be read from the server.</Note>
          ) : cal.data ? (
            <>
              <MonthCalendar compact cells={cells} onPick={setPicked} />
              <Note top={12}>
                {cells.find((c) => c.key === picked)?.label ?? 'Pick a day to see who is off'}. Approved leave only, India dates <Zone z="IST" />.
              </Note>
            </>
          ) : (
            <Note>{book.caps.request ? 'Reading the calendar.' : 'Your account cannot read the leave calendar.'}</Note>
          )}
        </CardBody>
      </Card>
    </>
  )
}
