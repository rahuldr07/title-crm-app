import { useStageName } from '@/domain/company/naming'
import { useSearch } from '@tanstack/react-router'
import { monthParam } from '@/shared/lib/searchParams'
import { useGo } from '@/shared/hooks/useGo'
import { Btn } from '@/shared/ui/Button'
import { PageHead } from '@/shared/ui/PageHead'
import { Tabs } from '@/shared/ui/Tabs'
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
import { RulesTab } from './tabs/RulesTab'
import { MyAttendance } from './MyAttendance'
import { useSession } from '@/domain/auth/SessionProvider'
import { attendanceTab, type AttendanceTab as Tab } from './attendanceTabs'
import { UNAVAILABLE } from './roster'
import { monthRows } from './attendance'

function Attendance() {
  const everyone = useStaff()
  const stageName = useStageName()
  const navigate = useGo()
  const { toast } = useUi()
  const clock = useTimeclock()

  const { can } = useSession()
  const search = useSearch({ from: '/attend' })
  const tab = attendanceTab(search.tab)
  const setTab = (t: Tab) => navigate({ to: '/attend', search: t === 'Today' ? {} : { tab: t }, replace: true })
  const month = monthParam(search.m, PAYMONTHS) ?? LATEST_PAY_MONTH
  const lateFilter = search.late ?? 'all'
  const setMonth = (m: string) => navigate({ to: '/attend', search: { ...search, m: m === LATEST_PAY_MONTH ? undefined : m }, replace: true })
  const setLateFilter = (f: string) => navigate({ to: '/attend', search: { ...search, late: f === 'all' ? undefined : f }, replace: true })

  useLeave()
  const list = everyone.filter((p) => p.dep.length && p.active !== false)
  const today = midnight(toIst(now()))
  const { lateGraceMins } = useTimeRules()

  const openPerson = (id: string) => navigate({ to: '/staff/$personId', params: { personId: id } })

  const openLate = clock.late.filter((x) => !x.waived)

  const inNow = list.filter((p) => {
    const m = clock.markOf(p.id)
    return m && m.in && !m.out
  }).length
  const onLeave = list.filter((p) => onLeaveOn(p.id, today)).length
  const flagged = list.filter((p) => !onLeaveOn(p.id, today) && p.avail === 'leave').length

  const tabs: [Tab, number | null][] = [
    ['Today', clock.waiting || null],
    ['Roster', null],
    ['By month', null],
    ['Late logins', openLate.length || null],
    ['Rules and sites', null],
  ]

  const sub =
    tab === 'Today'
      ? `${fmtDate(today)} IST · ${inNow} of ${list.length} working right now`
      : tab === 'By month'
        ? `${month} · ${list.length} people`
        : tab === 'Roster'
          ? 'A week at a time, four weeks ahead, with holidays, leave and swaps already in it'
          : tab === 'Late logins'
            ? `Last 30 days · ${lateGraceMins} minutes of grace before a punch counts as late`
            : can('people')
              ? 'Late logins and overtime, what they produce now, and where a punch counts as on site'
              : 'The time rules, and where a punch counts as on site'

  const exportMonth = () => {
    const out = downloadCSV(csvName(`attendance-${month.replace(' ', '-')}`), [
      ['Employee', 'Department', 'Days in month', 'Working days', 'Present', 'Paid leave', 'Unpaid'],
      ...monthRows(list, month).map(({ p, x }) => [p.n, stageName(p.dep[0] ?? ''), x.days, x.working, x.present, x.paidLeave, x.lop]),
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
        title="Attendance and time"
        sub={sub}
        actions={
          tab === 'By month' ? (
            <Btn variant="outline" onClick={exportMonth}>
              Export
            </Btn>
          ) : tab === 'Late logins' ? (
            <Btn variant="outline" onClick={exportLate}>
              Export
            </Btn>
          ) : undefined
        }
      />

      <Tabs tabs={tabs} value={tab} onChange={setTab}>
        {tab === 'Today' ? (
          <TodayTab
            list={list}
            inNow={inNow}
            onLeave={onLeave}
            flagged={flagged}
            stateOf={stateOf}
            openPerson={openPerson}
          />
        ) : null}

        {tab === 'Roster' ? <RosterTab list={list} today={today} /> : null}

        {tab === 'By month' ? (
          <MonthTab list={list} month={month} onMonth={setMonth} openPerson={openPerson} />
        ) : null}

        {tab === 'Late logins' ? (
          <LateTab
            list={list}
            today={today}
            filter={lateFilter}
            onFilter={setLateFilter}
            openPerson={openPerson}
          />
        ) : null}

        {tab === 'Rules and sites' ? <RulesTab /> : null}
      </Tabs>
    </>
  )
}

export default function AttendanceRoute() {
  const book = useAttendanceBook()
  const { can } = useSession()
  if (!book.server && !can('attendance.view')) return <MyAttendance />
  return (
    <RequireCap cap="all">
      <ServerScreen title="Attendance and time" needs={['attendance.punch']} connected={book.server} server={<ServerAttendance />} seed={<Attendance />} />
    </RequireCap>
  )
}
