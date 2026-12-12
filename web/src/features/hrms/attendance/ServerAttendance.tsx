import { useSearch } from '@tanstack/react-router'
import { useGo } from '@/shared/hooks/useGo'
import { Banner } from '@/shared/ui/Banner'
import { PageHead } from '@/shared/ui/PageHead'
import { TabPanel, Tabs } from '@/shared/ui/Tabs'
import { useAttendanceBook } from '@/domain/attendance/attendanceBook'
import { unreadNames } from '@/domain/attendance/attendance.map'
import { fmtDate, parseIso } from '@/shared/lib/format'
import { istToday } from '@/domain/attendance/useAttendanceServer'
import { LatePanel } from './server/LatePanel'
import { MonthPanel } from './server/MonthPanel'
import { RosterPanel } from './server/RosterPanel'
import { useRulesLink } from '@/shared/hooks/useRulesLink'
import { useSession } from '@/domain/auth/SessionProvider'
import { TeamToday } from './server/TeamToday'
import { MAIN_TAB_NAME, attendanceTab, TEAM_TABS, type AttendanceTab as Tab } from './attendanceTabs'
import { useVariant } from '@/shared/lib/appearance'

export function ServerAttendance() {
  const reference = useVariant() === 'reference'
  const book = useAttendanceBook()
  const { can } = useSession()
  const rules = useRulesLink('attendance', can('all') && can('people'))
  const navigate = useGo()
  const { tab: tabParam } = useSearch({ from: '/time' })
  const tab = attendanceTab(tabParam)
  const setTab = (t: Tab) => navigate({ to: '/time', search: t === 'Today' ? {} : { tab: t }, replace: true })
  const tabs: [Tab, number | null, string?][] = TEAM_TABS.map((t) => {
    const shown = reference ? undefined : MAIN_TAB_NAME[t]
    return shown ? [t, null, shown] : [t, null]
  })
  return (
    <>
      <PageHead
        band
        title="Team time"
        sub={`${fmtDate(parseIso(istToday()))} · All times IST`}
        more={[{ label: 'Who is off', onSelect: () => navigate({ to: '/me/time', search: { part: 'calendar' } }) }, ...rules]}
        tabs={<Tabs id="attend" tabs={tabs} value={tab} onChange={setTab} />}
      />
      {book.unread.length ? (
        <Banner tone="danger" title="Part of attendance could not be read from the server">
          Could not read: {unreadNames(book.unread)}. Reload to try again. Changes to those parts are off until they load.
        </Banner>
      ) : null}
      <TabPanel id="attend" index={TEAM_TABS.indexOf(tab)}>
        {tab === 'Today' ? <TeamToday /> : null}
        {tab === 'Schedule' ? <RosterPanel /> : null}
        {tab === 'Month' ? <MonthPanel /> : null}
        {tab === 'Late arrivals' ? <LatePanel /> : null}
      </TabPanel>
    </>
  )
}
