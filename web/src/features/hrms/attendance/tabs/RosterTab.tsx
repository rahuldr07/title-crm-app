import { Card } from '@/shared/ui/Card'
import { Chip } from '@/shared/ui/Chip'
import { MatrixTable, Th } from '@/shared/ui/MatrixTable'
import { useTimeclock } from '@/domain/attendance/TimeclockProvider'
import { HOLIDAYS } from '@/data/people'
import { shiftHours, shiftOf } from '@/domain/attendance/workingDay'
import { fmtDate, iso, usDate } from '@/shared/lib/format'
import type { Person } from '@/data/types'
import { onLeaveOn } from '@/domain/leave/leave'
import { Note } from '@/shared/ui/Layout'
import { Zone } from '@/shared/ui/Zone'

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

export function RosterTab({ list, today }: { list: Person[]; today: Date }) {
  const clock = useTimeclock()

  const days = [...Array(7)].map(
    (_, i) => new Date(today.getFullYear(), today.getMonth(), today.getDate() + i),
  )
  const holidayOn = (d: Date) => HOLIDAYS.find((h) => h.d === usDate(d))
  const swapOn = (p: Person, d: Date) =>
    clock.swaps.find((x) => x.st === 'approved' && x.d === usDate(d) && (x.from === p.id || x.to === p.id))

  return (
    <>
      <Card>
        <MatrixTable label="Who works which shift over the next seven days" min={220 + 7 * 104}>
          <thead>
            <tr>
              <Th className="min-w-47.5">Who</Th>
              {days.map((d) => {
                const h = holidayOn(d)
                return (
                  <Th key={iso(d)} className="text-center min-w-24">
                    {DAY_NAMES[d.getDay()]}
                    <div className="tf-muted font-normal text-label">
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
            {list.map((p) => {
              const sh = shiftOf(p)
              return (
                <tr key={p.id}>
                  <td>
                    <b>{p.n}</b>
                    <div className="tf-muted text-label">
                      {sh.n} · {shiftHours(sh)}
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
                          <span className="tf-muted text-label">
                            rest
                          </span>
                        ) : sw ? (
                          <Chip kind="b">Swap</Chip>
                        ) : (
                          <span className="font-mono tabular-nums text-label">
                            {sh.from} <Zone z="IST" />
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
      <Note top={10}>
        Seven days ahead, with holidays, approved leave and agreed swaps already in it. This is the
        view a person checks before asking for a day — and the one a lead checks before approving one.
      </Note>
    </>
  )
}
