import { useState } from 'react'
import { Card, CardHead } from '@/shared/ui/Card'
import { Btn, LinkButton } from '@/shared/ui/Button'
import { Select } from '@/shared/ui/Controls'
import { Inline, Note } from '@/shared/ui/Layout'
import { useStageName } from '@/domain/company/naming'
import { Chip } from '@/shared/ui/Chip'
import { Avatar } from '@/shared/ui/Avatar'
import { PRESENCE } from '@/domain/attendance/presence'
import { MatrixTable, Th } from '@/shared/ui/MatrixTable'
import { useTimeclock } from '@/domain/attendance/TimeclockProvider'
import { HOLIDAYS } from '@/data/people'
import { shiftHours, shiftOf } from '@/domain/attendance/workingDay'
import { fmtDate, iso, usDate } from '@/shared/lib/format'
import type { Person } from '@/data/types'
import { Zone } from '@/shared/ui/Zone'
import { rosterDay, weekFrom } from '@/domain/attendance/roster'

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

export function RosterTab({ list, today, stateOf }: { list: Person[]; today: Date; stateOf: (p: Person) => [string, 'v' | 'b' | 'r' | 'n'] }) {
  const clock = useTimeclock()
  const stageName = useStageName()
  const [week, setWeek] = useState(0)
  const [dep, setDep] = useState('all')
  const deps = [...new Set(list.flatMap((p) => p.dep.slice(0, 1)))]
  const shown = dep === 'all' ? list : list.filter((p) => p.dep[0] === dep)

  const days = weekFrom(today, week * 7)
  const last = days[6] ?? today
  const holidayOn = (d: Date) => HOLIDAYS.find((h) => h.d === usDate(d))
  const startOf = (p: Person) => shiftHours(shiftOf(p)).split('–')[0] ?? ''
  const summary = deps.map((d) => {
    const people = list.filter((p) => p.dep[0] === d)
    const starts = [...new Set(people.map(startOf))]
    const away = people.filter((p) => stateOf(p)[0] === PRESENCE.leave).length
    const inNow = people.filter((p) => stateOf(p)[1] === 'v').length
    return { d, n: people.length, starts: starts.length === 1 ? (starts[0] ?? '—') : 'Mixed', away, inNow }
  })

  return (
    <>
      <Card bottom={16}>
        <CardHead title="Department schedule" />
        <MatrixTable label={`Department schedule, ${fmtDate(today)}`} min={0}>
          <thead>
            <tr>
              <Th className="tf-table__no">S.No.</Th>
              <Th>Department</Th>
              <Th>Scheduled</Th>
              <Th>Shift starts (IST)</Th>
              <Th>On leave</Th>
              <Th>Checked in</Th>
            </tr>
          </thead>
          <tbody>
            {summary.map((r, n) => (
              <tr key={r.d}>
                <td className="tf-table__no">{n + 1}</td>
                <td>{stageName(r.d)}</td>
                <td className="tabular-nums">{r.n}</td>
                <td className="tabular-nums">{r.starts}</td>
                <td className="tabular-nums">{r.away}</td>
                <td className="tabular-nums">{r.inNow}</td>
              </tr>
            ))}
          </tbody>
        </MatrixTable>
      </Card>
      <Card bottom={16}>
        <CardHead title="Staff schedule" />
        <MatrixTable label={`Staff schedule, ${fmtDate(today)}`} min={0}>
          <thead>
            <tr>
              <Th className="tf-table__no">S.No.</Th>
              <Th>Employee</Th>
              <Th>Department</Th>
              <Th>Shift starts (IST)</Th>
              <Th>Status</Th>
            </tr>
          </thead>
          <tbody>
            {list.map((p, n) => {
              const [label, tone] = stateOf(p)
              return (
                <tr key={p.id}>
                  <td className="tf-table__no">{n + 1}</td>
                  <td>
                    <span className="flex items-center gap-2">
                      <Avatar name={p.n} small />
                      {p.n}
                    </span>
                  </td>
                  <td>{p.dep.map(stageName).join(', ')}</td>
                  <td className="tabular-nums">{startOf(p)}</td>
                  <td>
                    <Chip kind={tone}>{label}</Chip>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </MatrixTable>
      </Card>
      <h2 className="tf-heading mb-3">Week ahead</h2>
      <Inline wrap gap={8} justify="space-between" className="mb-3">
        <Inline wrap gap={8}>
          {week > 0 ? (
            <Btn variant="outline" onClick={() => setWeek(week - 1)}>
              ← Earlier
            </Btn>
          ) : null}
          <b className="tabular-nums" aria-live="polite">
            {fmtDate(days[0] ?? today)} to {fmtDate(last)}
          </b>
          {week < 3 ? (
            <Btn variant="outline" onClick={() => setWeek(week + 1)}>
              Later →
            </Btn>
          ) : null}
          {week ? (
            <LinkButton onClick={() => setWeek(0)}>This week</LinkButton>
          ) : null}
        </Inline>
        <div className="w-full min-[640px]:w-64">
        <Select
          label="Department"
          value={dep}
          onChange={setDep}
          options={[['all', 'Every department'] as const, ...deps.map((d) => [d, stageName(d)] as const)]}
        />
        </div>
      </Inline>
      <Card>
        <MatrixTable label={`Who works which shift, ${fmtDate(days[0] ?? today)} to ${fmtDate(last)}`} min={190 + 7 * 84}>
          <thead>
            <tr>
              <Th className="min-w-42">
                Who · shift <Zone z="IST" />
              </Th>
              {days.map((d) => {
                const h = holidayOn(d)
                return (
                  <Th key={iso(d)} className="text-center min-w-21">
                    {DAY_NAMES[d.getDay()]}
                    <div className="tf-muted font-normal text-13">
                      {fmtDate(d)}
                    </div>
                    {h ? (
                      <Chip kind="n">{h.n.split(' ')[0]}</Chip>
                    ) : null}
                  </Th>
                )
              })}
            </tr>
          </thead>
          <tbody>
            {shown.map((p) => {
              const sh = shiftOf(p)
              return (
                <tr key={p.id}>
                  <td>
                    <b>{p.n}</b>
                    <div className="text-13">
                      {sh.n} · {shiftHours(sh).replace(/ IST$/, '')}
                    </div>
                  </td>
                  {days.map((d) => {
                    const day = rosterDay(p, d, clock.swaps)
                    return (
                      <td key={iso(d)} className={day.label === 'Rest' ? 'text-center bg-surface2 text-13 text-ink2' : 'text-center'}>
                        {day.chip ? <Chip kind={day.chip}>{day.label}</Chip> : day.label === 'Rest' ? 'Rest' : <span className="text-13 text-ink2 tabular-nums"><span className="sr-only">Working from </span>{startOf(p)}</span>}
                      </td>
                    )
                  })}
                </tr>
              )
            })}
          </tbody>
        </MatrixTable>
      </Card>
      <Note top={10}>
        Each working day shows when the person’s shift starts. Shaded is their weekly rest day, and leave, holidays and swaps are tagged.
      </Note>
    </>
  )
}
