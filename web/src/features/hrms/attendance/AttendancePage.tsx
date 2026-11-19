import { useStageName } from '@/domain/company/naming'
import { Navigate, useSearch } from '@tanstack/react-router'
import { monthParam } from '@/shared/lib/searchParams'
import { useGo } from '@/shared/hooks/useGo'
import { PageHead } from '@/shared/ui/PageHead'
import { TabPanel, Tabs } from '@/shared/ui/Tabs'
import { RequireCap } from '@/shared/ui/RequireCap'
import { useUi } from '@/shared/ui/UiProvider'
import { useTimeclock } from '@/domain/attendance/TimeclockProvider'
import { PAYMONTHS } from '@/data/hrms'
import { useTimeRules } from '@/domain/attendance/timeRules'
import { LATEST_PAY_MONTH } from '@/domain/payroll/payruns'
import { clockNow, hm, ist, mins, shiftOf, worked } from '@/domain/attendance/workingDay'
import { whoName, useStaff } from '@/domain/people/roster'
import { fmtDate, midnight, toIst } from '@/shared/lib/format'
import { now } from '@/shared/lib/clock'
import { csvName, downloadCSV } from '@/shared/lib/csv'
import type { Person } from '@/data/types'
import { availOn, onLeaveOn } from '@/domain/leave/leave'
import { useLeave } from '@/domain/leave/leaveStore'
import { ServerScreen } from '@/shared/ui/ServerScreen'
import { useAttendanceBook } from '@/domain/attendance/attendanceBook'
import { ServerAttendance } from './ServerAttendance'
import { TodayTab } from './tabs/TodayTab'
import { RosterTab } from './tabs/RosterTab'
import { MonthTab } from './tabs/MonthTab'
import { LateTab } from './tabs/LateTab'
import { SETUP_TABS, attendanceTab, TEAM_TABS, type AttendanceTab as Tab } from './attendanceTabs'
import { homeWorked } from '@/domain/attendance/month'
import { UNAVAILABLE } from '@/domain/attendance/roster'
import { monthRows } from './attendance'
import { useRulesLink } from '@/shared/hooks/useRulesLink'
import { useSession } from '@/domain/auth/SessionProvider'

function Attendance() {
  const everyone = useStaff()
  const stageName = useStageName()
  const navigate = useGo()
  const { toast } = useUi()
  const clock = useTimeclock()

  const search = useSearch({ from: '/time' })
  const tab = attendanceTab(search.tab)
  const setTab = (t: Tab) => navigate({ to: '/time', search: t === 'Today' ? {} : { tab: t }, replace: true })
  const month = monthParam(search.m, PAYMONTHS) ?? LATEST_PAY_MONTH
  const lateFilter = search.late ?? 'all'
  const setMonth = (m: string) => navigate({ to: '/time', search: { ...search, m: m === LATEST_PAY_MONTH ? undefined : m }, replace: true })
  const setLateFilter = (f: string) => navigate({ to: '/time', search: { ...search, late: f === 'all' ? undefined : f }, replace: true })

  useLeave()
  const list = everyone.filter((p) => p.dep.length && p.active !== false)
  const today = midnight(toIst(now()))
  const { lateGraceMins } = useTimeRules()

  const openPerson = (id: string) => navigate({ to: '/people/$personId', params: { personId: id } })
  const openStats = (id: string) => navigate({ to: '/people/$personId', params: { personId: id }, search: { tab: 'Time' } })

  const openLate = clock.late.filter((x) => !x.waived)
  const { can } = useSession()
  const rulesLink = useRulesLink('attendance', can('all') && can('people'))

  const inNow = list.filter((p) => {
    const m = clock.markOf(p.id)
    return m && m.in && !m.out
  }).length
  const onLeave = list.filter((p) => onLeaveOn(p.id, today)).length
  const flagged = list.filter((p) => !onLeaveOn(p.id, today) && p.avail !== 'ok').length

  const tabs: [Tab, number | null][] = TEAM_TABS.map((t) => [t, t === 'Late marks' ? openLate.length || null : null])

  const sub =
    tab === 'Month'
      ? `${month} · ${list.length} people · All times IST`
      : tab === 'Roster'
        ? 'Four weeks ahead, with holidays, leave and swaps · All times IST'
        : tab === 'Late marks'
          ? `Last 30 days · ${lateGraceMins} minutes of grace before a punch counts as late · All times IST`
          : `${fmtDate(today)} · All times IST`

  const exportMonth = () => {
    const out = downloadCSV(csvName(`attendance-${month.replace(' ', '-')}`), [
      ['Employee', 'Department', 'Days in month', 'Working days', 'Present', 'Days at home', 'Paid leave', 'Unpaid'],
      ...monthRows(list, month).map(({ p, x }) => [p.n, stageName(p.dep[0] ?? ''), x.days, x.working, x.present, homeWorked(p, month), x.paidLeave, x.lop]),
    ])
    toast({ title: 'Export ready', rec: out.name, text: `${out.rows.length - 1} people` })
  }

  const exportLate = () => {
    const out = downloadCSV(csvName('late-logins'), [
      ['Date', 'Who', 'Shift', 'Due in', 'Punched', 'Late by (min)', 'Reason', 'Waived'],
      ...clock.late.map((x) => [
        fmtDate(x.d),
        whoName(x.who),
        x.shift,
        x.due,
        x.at,
        x.mins,
        x.why ?? '',
        x.waived ? 'yes' : '',
      ]),
    ])
    toast({ title: 'Export ready', rec: out.name, text: `${out.rows.length - 1} marks` })
  }

  const stateOf = (p: Person): [string, 'v' | 'b' | 'r' | 'n'] => {
    const m = clock.markOf(p.id)
    if (onLeaveOn(p.id, today)) return ['On leave', 'r']
    if (m && m.in && !m.out) return [`In — since ${ist(m.in)}`, 'v']
    if (m && m.out) return [`Done — ${hm(worked(m))}`, 'b']
    const flag = availOn(p, today)
    if (flag !== 'ok') return [UNAVAILABLE[flag], 'n']
    const from = shiftOf(p).from
    if (mins(clockNow()) < mins(from) + lateGraceMins) return [`Shift starts ${ist(from)}`, 'n']
    return ['Not marked', 'n']
  }

  return (
    <>
      <PageHead
        band
        title="Team time"
        sub={sub}
        more={[
          { label: 'Export the month', onSelect: exportMonth },
          { label: 'Export late marks', onSelect: exportLate },
          { label: 'Who is off', onSelect: () => navigate({ to: '/me/time', search: { part: 'calendar' } }) },
          ...rulesLink,
        ]}
        tabs={<Tabs id="attend" tabs={tabs} value={tab} onChange={setTab} />}
      />

      <TabPanel id="attend" index={tabs.findIndex((t) => (Array.isArray(t) ? t[0] : t) === tab)}>
        {tab === 'Today' ? (
          <TodayTab
            list={list}
            inNow={inNow}
            onLeave={onLeave}
            flagged={flagged}
            waiting={clock.waiting}
            stateOf={stateOf}
            atHome={(p) => clock.placeToday(p.id) === 'home' && !!clock.markOf(p.id)?.in}
            openPerson={openPerson}
          />
        ) : null}

        {tab === 'Roster' ? <RosterTab list={list} today={today} /> : null}

        {tab === 'Month' ? (
          <MonthTab list={list} month={month} onMonth={setMonth} openPerson={openStats} />
        ) : null}

        {tab === 'Late marks' ? (
          <LateTab
            list={list}
            today={today}
            filter={lateFilter}
            onFilter={setLateFilter}
            openPerson={openPerson}
          />
        ) : null}

      </TabPanel>
    </>
  )
}

export default function AttendanceRoute() {
  const book = useAttendanceBook()
  const { tab, ...rest } = useSearch({ from: '/time' })
  if (tab && SETUP_TABS.includes(tab)) return <Navigate to="/settings/$section" params={{ section: 'attendance' }} search={rest} replace />
  return (
    <RequireCap cap="all">
      <ServerScreen title="Team time" needs={['attendance.punch']} connected={book.server} server={<ServerAttendance />} seed={<Attendance />} />
    </RequireCap>
  )
}
