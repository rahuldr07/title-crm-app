import { Banner } from '@/shared/ui/Banner'
import { Chip } from '@/shared/ui/Chip'
import { Btn } from '@/shared/ui/Button'
import { DataTable, type DataRow } from '@/shared/ui/DataTable'
import { Note } from '@/shared/ui/Layout'
import { Fault } from '@/shared/ui/Fault'
import { useRefusal } from '@/shared/hooks/useRefusal'
import { useUi } from '@/shared/ui/UiProvider'
import { attendanceRefusal, useAttendanceBook } from '@/domain/attendance/attendanceBook'
import { lastThirty, useAttendanceWrites, useAttendanceWritesPending, useLate } from '@/domain/attendance/useAttendanceServer'
import { dayLabel, istClock, zoneLabel } from '@/shared/lib/ist'
import { csvName, downloadCSV } from '@/shared/lib/csv'
import { LateReasonForm } from './LateReasonForm'
import { FilterBar } from '@/shared/ui/FilterBar'

export function LatePanel() {
  const book = useAttendanceBook()
  const writes = useAttendanceWrites()
  const busy = useAttendanceWritesPending()
  const { toast, openModal, closeModal } = useUi()
  const span = lastThirty()
  const late = useLate(span.first, span.last, true)
  const mineId = book.today?.day.staff_member_id
  const waive = attendanceRefusal(book, 'Waiving a late mark', 'corrections')
  const [fault, refuse] = useRefusal()
  const setWaived = (x: { staff_member_id: string; work_on: string; full_name: string }, on: boolean) =>
    void writes.waive(x.staff_member_id, x.work_on, on).then((o) => {
      if (refuse(o.error))
        toast({
          title: on ? 'Waived' : 'Waiver removed',
          rec: x.full_name,
          action: { label: 'Undo', undo: true, on: () => setWaived(x, !on) },
        })
    })

  if (late.isPending) return <Note>Loading late logins.</Note>
  if (late.isError) {
    return (
      <Banner tone="danger" title="Late logins could not be read from the server">
        Reload to try again.
      </Banner>
    )
  }
  const grace = book.settings?.late_grace_minutes
  const rows: DataRow[] = late.data.map((x) => ({
    id: `${x.staff_member_id}-${x.work_on}`,
    c: [
      { v: dayLabel(x.work_on), mono: true },
      { v: x.full_name },
      { v: x.shift_name ?? '—', s: x.due ? `due ${x.due}` : undefined },
      { v: `${istClock(x.arrived)} ${zoneLabel()}`, mono: true },
      { v: `${x.late_minutes} min`, mono: true, tone: x.late_minutes > 30 ? 'bad' : 'warn' },
      {
        raw: x.reason ? (
          <span>{x.reason}</span>
        ) : x.staff_member_id === mineId ? (
          <Btn
            size="sm"
            variant="outline"
            onClick={() =>
              openModal({
                title: `Why were you late on ${dayLabel(x.work_on)}?`,
                body: <LateReasonForm day={x.work_on} onDone={(m) => { closeModal(); toast(m) }} onCancel={closeModal} />,
              })
            }
          >
            Give a reason
          </Btn>
        ) : (
          <span className="tf-muted">No reason given</span>
        ),
      },
      {
        raw: x.waived ? (
          <span className="flex items-center gap-2">
            <Chip kind="v">Waived</Chip>
            {waive ? null : (
              <Btn size="sm" variant="outline" busy={busy} onClick={() => setWaived(x, false)}>
                Undo
              </Btn>
            )}
          </span>
        ) : waive || x.staff_member_id === mineId ? (
          <span className="tf-muted text-13">{x.staff_member_id === mineId ? 'Yours' : '—'}</span>
        ) : (
          <Btn size="sm" variant="outline" busy={busy} onClick={() => setWaived(x, true)}>
            Waive
          </Btn>
        ),
      },
    ],
  }))

  const exportLate = () => {
    const out = downloadCSV(csvName('late-logins'), [
      ['Date', 'Who', 'Shift', 'Due in', `Punched (${zoneLabel()})`, 'Late by (min)', 'Reason', 'Waived'],
      ...late.data.map((x) => [dayLabel(x.work_on), x.full_name, x.shift_name ?? '', x.due ?? '', istClock(x.arrived), x.late_minutes, x.reason ?? '', x.waived ? 'yes' : '']),
    ])
    toast({ title: 'Export ready', rec: out.name, text: `${out.rows.length - 1} marks` })
  }

  return (
    <>
      <Fault text={fault} />
      <FilterBar facets={<>
        <Btn variant="outline" size="sm" onClick={exportLate}>
          Export
        </Btn>
      </>} />
      <DataTable
        mobile="cards"
        noun="late marks"
        min={900}
        cols={[{ l: 'Date', w: 110, f: 0 }, { l: 'Who', w: 160 }, { l: 'Shift', w: 150, f: 0 }, { l: 'Punched', w: 110, f: 0 }, { l: 'Late by', w: 90, f: 0 }, { l: 'Reason' }, { l: 'Waiver', w: 150, f: 0 }]}
        rows={rows}
        emptyText="Nobody was late in the last thirty days."
      />
      <Note top={12}>
        Last 30 days{grace === undefined ? '' : `, ${grace} minutes of grace before a punch counts as late`}. Times are India time. Waiving a mark needs permission to approve corrections and is never done on your own.
      </Note>
    </>
  )
}
