import { useState, type ReactNode } from 'react'
import { Banner } from '@/shared/ui/Banner'
import { Btn } from '@/shared/ui/Button'
import { Fault } from '@/shared/ui/Fault'
import { useUi } from '@/shared/ui/UiProvider'
import { withLocation } from '@/domain/attendance/workingDay'
import { attendanceRefusal, useAttendanceBook } from '@/domain/attendance/attendanceBook'
import { useAttendanceWrites, useAttendanceWritesPending } from '@/domain/attendance/useAttendanceServer'
import { DAY_STATUS, flagText, minutesText, nextPunch, punchAt } from '@/domain/attendance/attendance.map'
import { dayLabel, zoneLabel } from '@/shared/lib/ist'
import { blockedBy } from '@/shared/lib/buttonProps'
import { useRefusal } from '@/shared/hooks/useRefusal'
import { PunchClock } from './PunchClock'

export function PunchCard({ extra }: { extra?: ReactNode }) {
  const book = useAttendanceBook()
  const writes = useAttendanceWrites()
  const busy = useAttendanceWritesPending()
  const { toast } = useUi()
  const [waiting, setWaiting] = useState(false)
  const [fault, refuse] = useRefusal()
  const refused = attendanceRefusal(book, 'The time clock', 'punch', 'today')
  const t = book.today
  const next = nextPunch(t?.on_the_clock ?? false)

  const go = () => {
    setWaiting(true)
    withLocation((fix, error) => {
      void writes
        .punch({
          direction: next,
          location_consent: fix !== null,
          ...(fix ? { latitude: fix.lat, longitude: fix.lng, accuracy_metres: fix.acc } : {}),
        })
        .then((out) => {
          setWaiting(false)
          if (!refuse(out.refused ?? null)) return
          if (out.error) return toast({ tone: 'err', title: out.error })
          const when = out.value ? punchAt(out.value) : ''
          toast(`${next === 'in' ? 'Checked in' : 'Checked out'} at ${when} ${zoneLabel()}${fix ? '' : ` · ${error ?? 'no location'}`}`)
        })
    })
  }

  return (
    <div className="mb-4">
      <PunchClock
        status={t ? { kind: DAY_STATUS[t.day.status][1], label: DAY_STATUS[t.day.status][0] } : { kind: 'n', label: book.noRecord ? 'No time clock' : 'Not read' }}
        shift={t ? `${t.day.shift_name ?? 'No shift on your roster today'} · ${dayLabel(t.day.work_on)}` : 'Today'}
        figure={t ? minutesText(t.day.worked_minutes) : '—'}
        unit="worked"
        zone={zoneLabel()}
        facts={[
          ...(t?.punches ?? []).flatMap((p) => {
            const flag = flagText(p) ?? (p.located ? null : 'No location')
            return [[p.direction === 'in' ? 'In' : 'Out', punchAt(p)] as const, ...(flag ? [['Flag', flag] as const] : [])]
          }),
          ...(t?.day.late_minutes ? [['Late', `${t.day.late_minutes} min`] as const] : []),
        ]}
        actions={
          <>
            <Btn size="lg" {...blockedBy(refused, !t && 'Today could not be read.')} busy={busy || waiting} onClick={go}>
              {next === 'in' ? 'Check in' : 'Check out'}
            </Btn>
            {extra}
          </>
        }
      >
        <Fault text={fault} />
        {t ? null : <p>{book.noRecord ? 'Your account has no staff record, so there is no time clock for it.' : 'Today could not be read.'}</p>}
        {refused && book.noRecord ? <Banner tone="warning">{refused}</Banner> : null}
      </PunchClock>
    </div>
  )
}
