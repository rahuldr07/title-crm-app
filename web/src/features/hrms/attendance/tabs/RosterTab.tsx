import { useState } from 'react'
import { Card } from '@/shared/ui/Card'
import { Btn, LinkButton } from '@/shared/ui/Button'
import { Select } from '@/shared/ui/Controls'
import { Inline, Note } from '@/shared/ui/Layout'
import { useStageName } from '@/domain/company/naming'
import { Chip } from '@/shared/ui/Chip'
import { MatrixTable, Th } from '@/shared/ui/MatrixTable'
import { useTimeclock } from '@/domain/attendance/TimeclockProvider'
import { HOLIDAYS } from '@/data/people'
import { shiftHours, shiftOf } from '@/domain/attendance/workingDay'
import { fmtDate, iso, usDate } from '@/shared/lib/format'
import type { Person } from '@/data/types'
import { onLeaveOn } from '@/domain/leave/leave'
import { Zone } from '@/shared/ui/Zone'

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

export function RosterTab({ list, today }: { list: Person[]; today: Date }) {
  const clock = useTimeclock()
  const stageName = useStageName()
  const [week, setWeek] = useState(0)
  const [dep, setDep] = useState('all')
  const deps = [...new Set(list.flatMap((p) => p.dep.slice(0, 1)))]
  const shown = dep === 'all' ? list : list.filter((p) => p.dep[0] === dep)

  const days = [...Array(7)].map(
    (_, i) => new Date(today.getFullYear(), today.getMonth(), today.getDate() + week * 7 + i),
  )
  const last = days[6] ?? today
  const holidayOn = (d: Date) => HOLIDAYS.find((h) => h.d === usDate(d))
  const swapOn = (p: Person, d: Date) =>
    clock.swaps.find((x) => x.st === 'approved' && x.d === usDate(d) && (x.from === p.id || x.to === p.id))

  return (
    <>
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
        <MatrixTable label={`Who works which shift, ${fmtDate(days[0] ?? today)} to ${fmtDate(last)}`} min={220 + 7 * 96}>
          <thead>
            <tr>
              <Th className="min-w-47.5">
                Who · shift <Zone z="IST" />
              </Th>
              {days.map((d) => {
                const h = holidayOn(d)
                return (
                  <Th key={iso(d)} className="text-center min-w-24">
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
                    const h = holidayOn(d)
                    const off = onLeaveOn(p.id, d)
                    const sw = swapOn(p, d)
                    const rest = d.getDay() === 0
                    return (
                      <td key={iso(d)} className="text-center">
                        {h && !h.opt ? (
                          <Chip kind="n">Holiday</Chip>
                        ) : off ? (
                          <Chip kind="r">Leave</Chip>
                        ) : rest ? (
                          <span className="text-13">Rest</span>
                        ) : sw ? (
                          <Chip kind="b">Swap</Chip>
                        ) : (
                          <span className="text-13" aria-label="Working">
                            <span aria-hidden="true">·</span>
                          </span>
                        )}
                      </td>
                    )
                  })}
                </tr>
              )
            })}
          </tbody>
        </MatrixTable>
      </Card>
      <Note top={10}>A dot is an ordinary working day on the person’s own shift. Only what differs is named.</Note>
    </>
  )
}
