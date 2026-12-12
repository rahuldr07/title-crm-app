import { useStageName } from '@/domain/company/naming'
import { Avatar } from '@/shared/ui/Avatar'
import { Kpi, Kpis } from '@/shared/ui/Kpi'
import { SectionHead } from '@/shared/ui/PageHead'
import { homeWorked } from '@/domain/attendance/month'
import { useTimeclock } from '@/domain/attendance/TimeclockProvider'
import { useLeave } from '@/domain/leave/leaveStore'
import { monthNote, runIn, useRuns } from '@/domain/payroll/payruns'
import { PAYMONTHS } from '@/data/hrms'
import { whoName } from '@/domain/people/roster'
import type { Person } from '@/data/types'
import { DataTable } from '@/shared/ui/DataTable'
import { monthRows, punchRows } from '@/features/hrms/attendance/attendance'
import { fmtUsDate } from '@/shared/lib/format'
import { Zone } from '@/shared/ui/Zone'
import { Meter } from '@/shared/ui/Bar'
import { Inline, Note } from '@/shared/ui/Layout'
import { LinkButton, Pill } from '@/shared/ui/Button'
import { FilterBar } from '@/shared/ui/FilterBar'
import { Conversations } from './Conversations'
import { useVariant } from '@/shared/lib/appearance'

export function MonthTab({
  list,
  month,
  onMonth,
  openPerson,
}: {
  list: Person[]
  month: string
  onMonth: (m: string) => void
  openPerson: (id: string) => void
}) {
  const reference = useVariant() === 'reference'
  const clock = useTimeclock()
  const leave = useLeave()
  const runs = useRuns()
  const stageName = useStageName()

  const rows = monthRows(list, month)
  const home = (p: Person) => homeWorked(p, month)
  const tot = rows.reduce(
    (a, { x }) => ({
      present: a.present + x.present,
      lop: a.lop + x.lop,
      leave: a.leave + x.paidLeave,
      working: a.working + x.working,
    }),
    { present: 0, lop: 0, leave: 0, working: 0 },
  )

  return (
    <>
      <FilterBar label="Month" facets={<>
        {PAYMONTHS.map((m) => (
          <Pill key={m} on={month === m} onClick={() => onMonth(m)}>
            {m}
          </Pill>
        ))}
      </>} />

      <Kpis>
        <Kpi title="Days worked" value={tot.present} detail={`of ${tot.working} possible`} />
        <Kpi title="Days at home" value={rows.reduce((a, { p }) => a + home(p), 0)} detail="worked from home" />
        <Kpi title="On leave" value={tot.leave} detail="paid, against balance" />
        <Kpi
          title="Unpaid days"
          value={tot.lop}
          valueTone={tot.lop ? 'warn' : 'ok'}
          tone={tot.lop ? 'warn' : undefined}
          detail="these become payslip deductions"
        />
        <Kpi title="People with unpaid days" value={rows.filter(({ x }) => x.lop > 0).length} detail={`of ${list.length} on the team`} />
      </Kpis>

      <SectionHead>Person by person</SectionHead>
      <DataTable
        key={month}
        noun="people"
        min={1020}
        mobile="cards"
        cols={[
          { l: 'Name', w: reference ? 180 : 190, f: 0 },
          { l: 'Department', w: reference ? 110 : 130, f: 0 },
          { l: 'Present', w: reference ? 80 : 100, f: 0 },
          { l: 'At home', w: reference ? 80 : 100, f: 0 },
          { l: 'Leave', w: reference ? 70 : 100, f: 0 },
          { l: 'Unpaid', w: reference ? 70 : 100, f: 0 },
          { l: 'Of the working days' },
        ]}
        rows={rows.map(({ p, x, pct }) => ({
          id: p.id,
          onClick: () => openPerson(p.id),
          c: [
            {
              raw: (
                <Inline gap={8}>
                  <Avatar name={p.n} />
                  <LinkButton label={`${p.n}’s stats`} onClick={() => openPerson(p.id)}>
                    {p.n}
                  </LinkButton>
                </Inline>
              ),
              sort: p.n,
            },
            { v: stageName(p.dep[0] ?? '—'), tone: 'gr', small: true },
            { v: x.present, mono: true },
            { v: home(p) || '—', mono: true, sort: home(p) },
            { v: x.paidLeave || '—', mono: true, tone: x.paidLeave ? undefined : 'gr', sort: x.paidLeave },
            { v: x.lop || '—', mono: true, tone: x.lop ? 'warn' : 'gr', sort: x.lop },
            {
              raw: (
                <Meter value={x.present} max={x.working} tone={pct < 80 ? 'warn' : 'ok'} />
              ),
              s: `${pct}% of ${x.working}`,
              sort: pct,
            },
          ],
        }))}
        emptyText="Nobody is on the team in this view, so there is no attendance to show. Add people under People, or pick another month."
      />
      <Note top={10}>{monthNote(month, runIn(runs, month).state)}</Note>

      <Conversations list={list} leave={leave} openPerson={openPerson} />

      {clock.punches.length ? (
        <>
          <SectionHead>Punch log — {clock.punches.length}</SectionHead>
          <DataTable
            mobile="cards"
            noun="punches"
            min={reference ? 640 : 720}
            cols={[
              { l: 'Date', w: 110, f: 0 },
              { l: 'Who', w: 180, f: 0 },
              { l: 'Time', w: 90, f: 0 },
              { l: 'In or out', w: 100, f: 0 },
              { l: 'Where' },
            ]}
            rows={punchRows(clock.punches).map(({ l, id, day }) => ({
              id,
              c: [
                { v: fmtUsDate(l.d), small: true, sort: day },
                { v: whoName(l.who), small: true },
                {
                  raw: (
                    <span className="font-mono tabular-nums">
                      {l.t} <Zone z="IST" />
                    </span>
                  ),
                  sort: l.t,
                },
                { v: l.kind === 'in' ? 'In' : 'Out', chip: l.kind === 'in' ? 'v' : 'n' },
                {
                  v: `${l.inside ? '✓ ' : '◷ '}${l.where}${l.acc ? ` · ±${l.acc} m` : ''}`,
                  tone: l.inside ? undefined : 'warn',
                  small: true,
                },
              ],
            }))}
            emptyText="Nobody has punched in yet. Punches appear here as people clock in and out."
          />
          <Note top={10}>
            Punches are never deleted; a correction is added on top.
          </Note>
        </>
      ) : null}
    </>
  )
}
