import { useState } from 'react'
import { Chip } from '@/shared/ui/Chip'
import { Banner } from '@/shared/ui/Banner'
import { Card } from '@/shared/ui/Card'
import { MatrixTable, Th } from '@/shared/ui/MatrixTable'
import { Note } from '@/shared/ui/Layout'
import { Fault } from '@/shared/ui/Fault'
import { useRefusal } from '@/shared/hooks/useRefusal'
import { Select } from '@/shared/ui/Controls'
import { useUi } from '@/shared/ui/UiProvider'
import { attendanceRefusal, useAttendanceBook } from '@/domain/attendance/attendanceBook'
import { istToday, useAttendanceWrites, useAttendanceWritesPending, useRoster } from '@/domain/attendance/useAttendanceServer'
import { weekFrom, weekdayShort } from '@/domain/attendance/attendance.map'
import { dayLabel, zoneLabel } from '@/shared/lib/ist'

const NONE = 'none'

export function RosterPanel() {
  const book = useAttendanceBook()
  const writes = useAttendanceWrites()
  const busy = useAttendanceWritesPending()
  const { toast } = useUi()
  const [fault, refuse] = useRefusal()
  const [first] = useState(istToday)
  const days = weekFrom(first, 7)
  const last = days[6] ?? first
  const roster = useRoster(first, last, book.caps.view)
  const refused = attendanceRefusal(book, 'Changing the roster', 'manage', 'shifts')
  const shifts = new Map(book.shifts.map((s) => [s.id, s]))
  const options = [[NONE, 'Off'] as const, ...book.shifts.map((s) => [s.id, `${s.name} ${s.starts_at}`] as const)]

  if (!book.caps.view) return <Note>The roster needs the “attendance.view” capability. You see your own days on the Today tab.</Note>
  if (roster.isPending) return <Note>Loading the roster.</Note>
  if (roster.isError) {
    return (
      <Banner tone="danger" title="The roster could not be read from the server">
        Reload to try again.
      </Banner>
    )
  }

  return (
    <>
      <Fault text={fault} />
      <Card>
        <MatrixTable label="Who works which shift over the next seven days" min={220 + 7 * 124}>
          <thead>
            <tr>
              <Th className="min-w-47.5">Who</Th>
              {days.map((d) => (
                <Th key={d} className="text-center min-w-28">
                  {weekdayShort(d)}
                  <div className="tf-muted font-normal text-label">{dayLabel(d)}</div>
                </Th>
              ))}
            </tr>
          </thead>
          <tbody>
            {roster.data.map((row) => (
              <tr key={row.staff_member_id}>
                <td>
                  <b>{row.full_name}</b>
                </td>
                {row.days.map((cell) => {
                  const held = cell.shift_id ?? NONE
                  return (
                    <td key={cell.work_on} className="text-center">
                      {cell.holiday ? <Chip kind="n">Holiday</Chip> : null}
                      {book.caps.manage && !refused ? (
                        <Select
                          label={`${row.full_name}, ${dayLabel(cell.work_on)}`}
                          value={held}
                          options={options}
                          disabled={busy}
                          onChange={(v) =>
                            void writes.entry(row.staff_member_id, cell.work_on, v === NONE ? null : v).then((o) => {
                              if (refuse(o.error)) toast({ title: 'Roster updated', rec: `${row.full_name}, ${dayLabel(cell.work_on)}` })
                            })
                          }
                        />
                      ) : cell.shift_id ? (
                        <span className="font-mono tabular-nums text-label">
                          {shifts.get(cell.shift_id)?.starts_at ?? 'Shift'} {zoneLabel()}
                        </span>
                      ) : (
                        <span className="tf-muted text-label">{cell.holiday ? '' : 'off'}</span>
                      )}
                      {cell.source === 'swap' ? <Chip kind="b">Swap</Chip> : null}
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </MatrixTable>
      </Card>
      <Note top={10}>
        Seven days from today in India time, with holidays and agreed swaps already in it.
        {book.caps.manage ? ' Choose a shift in a cell to change that day only.' : ''}
        {book.shifts.length ? '' : ' No shifts are defined yet, add them under Setup.'}
      </Note>
    </>
  )
}
