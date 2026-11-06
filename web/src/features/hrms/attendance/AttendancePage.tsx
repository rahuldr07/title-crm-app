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
import { ATT } from '@/data/hrms'
import { useTimeRules } from '@/domain/attendance/timeRules'
import { LATEST_PAY_MONTH } from '@/domain/payroll/payruns'
import { AVAIL } from '@/data/people'
import { clockNow, hm, ist, mins, shiftOf, worked } from '@/domain/attendance/workingDay'
import { whoName, useStaff } from '@/domain/people/roster'
import { fmtDate, labelOf } from '@/shared/lib/format'
import { now } from '@/shared/lib/clock'
import { csvName, downloadCSV } from '@/shared/lib/csv'
import type { Person } from '@/data/types'
import { onLeaveOn } from '@/domain/leave/leave'
import { ServerScreen } from '@/shared/ui/ServerScreen'
import { useAttendanceBook } from '@/domain/attendance/attendanceBook'
import { ServerAttendance } from './ServerAttendance'
import { TodayTab } from './tabs/TodayTab'
import { RosterTab } from './tabs/RosterTab'
import { MonthTab } from './tabs/MonthTab'
import { LateTab } from './tabs/LateTab'
import { PatternsTab } from './tabs/PatternsTab'
import { HowTab } from './tabs/HowTab'
import { RulesTab } from './tabs/RulesTab'
import { MyAttendance } from './MyAttendance'
import { useSession } from '@/domain/auth/SessionProvider'

type Tab = 'Today' | 'Roster' | 'By month' | 'Late logins' | 'Patterns' | 'Rules' | 'How it works'

const TABS: Tab[] = ['Today', 'Roster', 'By month', 'Late logins', 'Patterns', 'Rules', 'How it works']
const isTab = (t?: string): t is Tab => !!t && (TABS as string[]).includes(t)
function Attendance() {
  const everyone = useStaff()
  const stageName = useStageName()
  const navigate = useGo()
  const { toast } = useUi()
  const clock = useTimeclock()

  const { can } = useSession()
  const search = useSearch({ from: '/attend' })
  const tab: Tab = isTab(search.tab) && (search.tab !== 'Rules' || can('people')) ? search.tab : 'Today'
  const setTab = (t: Tab) => navigate({ to: '/attend', search: t === 'Today' ? {} : { tab: t }, replace: true })
  const month = monthParam(search.m, Object.keys(ATT)) ?? LATEST_PAY_MONTH
  const lateFilter = search.late ?? 'all'
  const setMonth = (m: string) => navigate({ to: '/attend', search: { ...search, m: m === LATEST_PAY_MONTH ? undefined : m }, replace: true })
  const setLateFilter = (f: string) => navigate({ to: '/attend', search: { ...search, late: f === 'all' ? undefined : f }, replace: true })

  const list = everyone.filter((p) => p.dep.length && p.active !== false)
  const roll = ATT[month] ?? {}
  const today = now()
  const { lateGraceMins } = useTimeRules()

  const openPerson = (id: string) => navigate({ to: '/staff/$personId', params: { personId: id } })

  const openLate = clock.late.filter((x) => !x.waived)

  const inNow = list.filter((p) => {
    const m = clock.markOf(p.id)
    return m && m.in && !m.out
  }).length
  const awayToday = list.filter((p) => onLeaveOn(p.id, today)).length

  const tabs: [Tab, number | null][] = [
    ['Today', clock.waiting || null],
    ['Roster', null],
    ['By month', null],
    ['Late logins', openLate.length || null],
    ['Patterns', null],
    ...(can('people') ? [['Rules', null] as [Tab, null]] : []),
    ['How it works', null],
  ]

  const sub =
    tab === 'Today'
      ? `${fmtDate(today)} · ${inNow} of ${list.length} working right now`
      : tab === 'By month'
        ? `${month} · ${list.length} people`
        : tab === 'Roster'
          ? 'A week at a time, four weeks ahead, with holidays, leave and swaps already in it'
          : tab === 'Late logins'
            ? `Last 30 days · ${lateGraceMins} minutes of grace before a punch counts as late`
            : tab === 'Patterns'
              ? 'Absence worth a conversation, rather than absence in total'
              : tab === 'Rules'
                ? 'Late logins and overtime: what counts, and what it produces now'
                : 'Where a punch counts as on site'

  const exportMonth = () => {
    const out = downloadCSV(csvName(`attendance-${month.replace(' ', '-')}`), [
      ['Employee', 'Department', 'Days in month', 'Working days', 'Present', 'Paid leave', 'Unpaid'],
      ...list.map((p) => {
        const x = roll[p.id]
        return [p.n, stageName(p.dep[0] ?? ''), x?.days, x?.working, x?.present, x?.paidLeave, x?.lop]
      }),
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
    if (p.avail !== 'ok') return [labelOf(AVAIL, p.avail)[0], 'n']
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
            today={today}
            inNow={inNow}
            awayToday={awayToday}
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

        {tab === 'Patterns' ? <PatternsTab list={list} openPerson={openPerson} /> : null}

        {tab === 'Rules' ? <RulesTab /> : null}

        {tab === 'How it works' ? <HowTab /> : null}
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
