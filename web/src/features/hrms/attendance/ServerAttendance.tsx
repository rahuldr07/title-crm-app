import { useState } from 'react'
import { Banner } from '@/shared/ui/Banner'
import { PageHead } from '@/shared/ui/PageHead'
import { Tabs } from '@/shared/ui/Tabs'
import { Note } from '@/shared/ui/Layout'
import { attendanceRefusal, useAttendanceBook } from '@/domain/attendance/attendanceBook'
import { toDecide } from '@/domain/attendance/attendance.map'
import { ApprovalsTab } from './server/ApprovalsTab'
import { LatePanel } from './server/LatePanel'
import { MonthPanel } from './server/MonthPanel'
import { PunchStrip } from '@/shared/ui/clock/PunchStrip'
import { RosterPanel } from './server/RosterPanel'
import { SetupPanel } from './server/SetupPanel'
import { TeamToday } from './server/TeamToday'

type Tab = 'Today' | 'Approvals' | 'Roster' | 'This month' | 'Late logins' | 'Setup'

export function ServerAttendance() {
  const book = useAttendanceBook()
  const [tab, setTab] = useState<Tab>('Today')
  const waiting = toDecide(book.corrections, book.overtime, book.swaps)
  const unreadAny = book.unread.length > 0
  const refusedClock = attendanceRefusal(book, 'The time clock', 'punch')
  const tabs: [Tab, number | null][] = [
    ['Today', null],
    ['Approvals', waiting || null],
    ['Roster', null],
    ['This month', null],
    ['Late logins', null],
    ['Setup', null],
  ]
  return (
    <>
      <PageHead title="Attendance and time" sub="Punches, rosters and approvals, counted in India time." />
      {unreadAny ? (
        <Banner kind="d" icon="⚑" title="Part of attendance could not be read from the server">
          {book.unread.join(', ')}. Reload to try again. Changes to those parts are off until they load.
        </Banner>
      ) : null}
      {refusedClock && !book.noRecord ? <Note>{refusedClock}</Note> : null}
      <Tabs tabs={tabs} value={tab} onChange={setTab}>
        {tab === 'Today' ? (
          <>
            <PunchStrip />
            <TeamToday />
          </>
        ) : null}
        {tab === 'Approvals' ? <ApprovalsTab /> : null}
        {tab === 'Roster' ? <RosterPanel /> : null}
        {tab === 'This month' ? <MonthPanel /> : null}
        {tab === 'Late logins' ? <LatePanel /> : null}
        {tab === 'Setup' ? <SetupPanel /> : null}
      </Tabs>
    </>
  )
}
