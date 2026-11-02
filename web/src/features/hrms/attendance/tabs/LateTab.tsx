import { Fault } from '@/shared/ui/Fault'
import { useRefusal } from '@/shared/hooks/useRefusal'
import { Assumption } from '@/shared/ui/Banner'
import { Avatar } from '@/shared/ui/Avatar'
import { Btn, Pill } from '@/shared/ui/Button'
import { Kpi, Kpis } from '@/shared/ui/Kpi'
import { SectionHead } from '@/shared/ui/PageHead'
import { useUi } from '@/shared/ui/UiProvider'
import { useTimeclock } from '@/domain/attendance/TimeclockProvider'
import { useTimeRules } from '@/domain/attendance/timeRules'
import { hm, ist, shiftOf } from '@/domain/attendance/workingDay'
import { whoName } from '@/domain/people/roster'
import type { Person } from '@/data/types'
import { DataTable } from '@/shared/ui/DataTable'
import { lateByPerson } from '@/features/hrms/attendance/attendance'
import { fmtDate } from '@/shared/lib/format'
import { Inline, Note } from '@/shared/ui/Layout'

const REPEAT_AT = 3

export function LateTab({
  list,
  today,
  filter,
  onFilter,
  openPerson,
}: {
  list: Person[]
  today: Date
  filter: string
  onFilter: (f: string) => void
  openPerson: (id: string) => void
}) {
  const { toast } = useUi()
  const [fault, refuse] = useRefusal()
  const clock = useTimeclock()
  const { lateGraceMins } = useTimeRules()

  const open = clock.late.filter((x) => !x.waived)
  const waived = clock.late.filter((x) => x.waived)
  const thisMonth = open.filter((x) => x.d.getMonth() === today.getMonth())
  const minsLost = open.reduce((a, x) => a + x.mins, 0)

  const byPerson = lateByPerson(list, open)

  const repeat = byPerson.filter((x) => x.n >= REPEAT_AT)
  const rows =
    filter === 'repeat'
      ? open.filter((x) => repeat.some((r) => r.p.id === x.who))
      : filter === 'unexplained'
        ? open.filter((x) => !x.why)
        : filter === 'waived'
          ? waived
          : open

  const filters: [string, string, number][] = [
    ['all', 'All', open.length],
    ['repeat', 'Repeats', open.filter((x) => repeat.some((r) => r.p.id === x.who)).length],
    ['unexplained', 'No reason given', open.filter((x) => !x.why).length],
    ['waived', 'Waived', waived.length],
  ]

  return (
    <>
      <Kpis>
        <Kpi
          title="Late this month"
          value={<span className={thisMonth.length ? 'warn' : 'ok'}>{thisMonth.length}</span>}
          tone={thisMonth.length ? 'warn' : undefined}
          detail={`${open.length} across the last 30 days`}
          onClick={() => onFilter('all')}
        />
        <Kpi title="People affected" value={byPerson.length} detail={`of ${list.length} on the team`} />
        <Kpi
          title="Repeatedly late"
          value={<span className={repeat.length ? 'bad' : 'ok'}>{repeat.length}</span>}
          tone={repeat.length ? 'bad' : undefined}
          detail={`${REPEAT_AT} or more times in the range`}
          onClick={() => onFilter('repeat')}
        />
        <Kpi
          title="Time lost"
          value={hm(minsLost)}
          detail="against shift starts"
          onClick={() => onFilter('unexplained')}
        />
      </Kpis>

      {repeat.length ? (
        <div className="bnr r">
          <span className="bi">◷</span>
          <div>
            <div className="bt">
              {repeat.length} {repeat.length === 1 ? 'person is' : 'people are'} late often enough to be
              a pattern
            </div>
            {repeat.map((x) => `${x.p.n} — ${x.n} times, worst ${x.worst} minutes`).join(' · ')}. A
            pattern is usually a shift that does not fit someone’s commute or household, not a
            discipline problem. The useful next step is asking, and moving them to a shift that works —
            not a warning.
          </div>
        </div>
      ) : (
        <div className="bnr v">
          <span className="bi">✓</span>
          <div>
            <div className="bt">Nobody is repeatedly late</div>
            Every late mark in range is a one-off. Worth leaving alone.
          </div>
        </div>
      )}

      <SectionHead>Person by person</SectionHead>
      <Fault text={fault} />
      <DataTable
        noun="people"
        min={880}
        cols={[
          { l: 'Name', w: 200, f: 0 },
          { l: 'Shift', w: 130, f: 0 },
          { l: 'Times', w: 90, f: 0 },
          { l: 'Total late', w: 100, f: 0 },
          { l: 'Worst', w: 110, f: 0 },
          { l: 'Most recent' },
        ]}
        rows={byPerson.map((x) => {
          const sh = shiftOf(x.p)
          return {
            id: x.p.id,
            onClick: () => openPerson(x.p.id),
            c: [
              {
                raw: (
                  <Inline gap={8}>
                    <Avatar name={x.p.n} />
                    <div className="v">{x.p.n}</div>
                  </Inline>
                ),
                sort: x.p.n,
              },
              {
                v: (
                  <>
                    {sh.n}
                    <div className="mono text-label">from {ist(sh.from)}</div>
                  </>
                ),
                tone: 'gr', small: true,
                sort: sh.from,
              },
              { v: x.n, mono: true, tone: x.n >= REPEAT_AT ? 'bad' : undefined },
              { v: hm(x.mins), mono: true, sort: x.mins },
              { v: `${x.worst}m`, mono: true, tone: x.worst >= 45 ? 'warn' : 'gr', sort: x.worst },
              {
                v: (
                  <>
                    {x.last ? `${fmtDate(x.last.d)} · in at ${ist(x.last.at)}` : '—'}
                    <div className="s">{x.last?.why ?? <span className="gr">no reason given</span>}</div>
                  </>
                ),
                small: true,
                sort: x.last ? +x.last.d : undefined,
              },
            ],
          }
        })}
        emptyText="Nobody has been late in this range. A punch after the shift start and its grace period shows up here."
      />

      <SectionHead>Every late punch</SectionHead>
      <div className="fbar" role="group" aria-label="Filter late logins">
        {filters.map(([k, label, n]) => (
          <Pill key={k} on={filter === k} onClick={() => onFilter(k)}>
            {label} <span className="mono">{n}</span>
          </Pill>
        ))}
      </div>
      <DataTable
        noun="late punches"
        min={900}
        cols={[
          { l: 'Date', w: 110, f: 0 },
          { l: 'Who', w: 180, f: 0 },
          { l: 'Due in', w: 120, f: 0 },
          { l: 'Punched', w: 100, f: 0 },
          { l: 'Late by', w: 90, f: 0 },
          { l: 'Reason given' },
          { l: '', w: 100, f: 0, sort: false },
        ]}
        rows={rows.map((x) => ({
          id: x.id,
          className: x.waived ? 'opacity-55' : undefined,
          c: [
            { v: fmtDate(x.d), mono: true, sort: +x.d },
            {
              raw: (
                <Inline gap={8}>
                  <Avatar name={whoName(x.who)} />
                  <div className="v">{whoName(x.who)}</div>
                </Inline>
              ),
              sort: whoName(x.who),
            },
            {
              v: (
                <>
                  {ist(x.due)}
                  <span className="text-label"> · {x.shift}</span>
                </>
              ),
              mono: true,
              tone: 'gr',
              sort: x.due,
            },
            { v: ist(x.at), mono: true, sort: x.at },
            { v: `${x.mins}m`, mono: true, tone: x.mins >= 45 ? 'bad' : 'warn', sort: x.mins },
            { v: x.why ?? <span className="gr">none</span>, small: true, sort: x.why ?? undefined },
            {
              raw: (
                <Btn
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    const next = !x.waived
                    if (refuse(clock.setWaived(x.id, next))) toast(next ? 'Waived — it stays in the log' : 'Waiver removed')
                  }}
                >
                  {x.waived ? 'Undo' : 'Waive'}
                </Btn>
              ),
            },
          ],
        }))}
        emptyText={
          filter === 'all'
            ? 'Nobody has been late in this range. A punch after the shift start and its grace period shows up here.'
            : 'No late punch fits this filter. Choose All to see every one.'
        }
      />
      <Assumption title="Waiving is a record, not an erasure">
        A waived mark stays in the log and in the export — it simply stops counting towards the
        pattern. <b>Attendance figures people cannot see the workings of are the ones they stop
        trusting</b>, so nothing here is deleted, only annotated.
      </Assumption>
      <Note top={12}>
        The grace period is {lateGraceMins} minutes, set under <b>How it works</b>. A punch
        inside it is not recorded as late at all.
      </Note>
    </>
  )
}
