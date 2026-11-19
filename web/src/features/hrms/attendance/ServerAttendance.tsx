import { useSearch } from '@tanstack/react-router'
import { useGo } from '@/shared/hooks/useGo'
import { Banner } from '@/shared/ui/Banner'
import { PageHead } from '@/shared/ui/PageHead'
import { TabPanel, Tabs } from '@/shared/ui/Tabs'
import { Fault } from '@/shared/ui/Fault'
import { attendanceRefusal, useAttendanceBook } from '@/domain/attendance/attendanceBook'
import { toDecide, unreadNames } from '@/domain/attendance/attendance.map'
import { ApprovalsTab } from './server/ApprovalsTab'
import { LatePanel } from './server/LatePanel'
import { MonthPanel } from './server/MonthPanel'
import { PunchStrip } from '@/shared/ui/clock/PunchStrip'
import { RosterPanel } from './server/RosterPanel'
import { useRulesLink } from '@/shared/hooks/useRulesLink'
import { useSession } from '@/domain/auth/SessionProvider'
import { TeamToday } from './server/TeamToday'

type Tab = 'Today' | 'Approvals' | 'Roster' | 'This month' | 'Late logins'

const TAB_NAMES: Tab[] = ['Today', 'Approvals', 'Roster', 'This month', 'Late logins']
const isTab = (t?: string): t is Tab => !!t && (TAB_NAMES as string[]).includes(t)

export function ServerAttendance() {
  const book = useAttendanceBook()
  const { can } = useSession()
  const rules = useRulesLink('attendance', can('all') && can('people'))
  const navigate = useGo()
  const { tab: tabParam } = useSearch({ from: '/time' })
  const tab: Tab = isTab(tabParam) ? tabParam : 'Today'
  const setTab = (t: Tab) => navigate({ to: '/time', search: t === 'Today' ? {} : { tab: t }, replace: true })
  const waiting = toDecide(book.corrections, book.overtime, book.swaps)
  const unreadAny = book.unread.length > 0
  const refusedClock = attendanceRefusal(book, 'The time clock', 'punch')
  const tabs: [Tab, number | null][] = [
    ['Today', null],
    ['Approvals', waiting || null],
    ['Roster', null],
    ['This month', null],
    ['Late logins', null],
  ]
  return (
    <>
      <PageHead band title="Attendance and time" more={rules} tabs={<Tabs id="attend" tabs={tabs} value={tab} onChange={setTab} />} />
      {unreadAny ? (
        <Banner tone="danger" title="Part of attendance could not be read from the server">
          Could not read: {unreadNames(book.unread)}. Reload to try again. Changes to those parts are off until they load.
        </Banner>
      ) : null}
      <Fault text={refusedClock && !book.noRecord ? refusedClock : null} />
      <TabPanel id="attend" index={tabs.findIndex(([t]) => t === tab)}>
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
      </TabPanel>
    </>
  )
}
