import { useState, type ReactNode } from 'react'
import { Banner } from '@/shared/ui/Banner'
import { Btn } from '@/shared/ui/Button'
import { Card, Label } from '@/shared/ui/Card'
import { Chip } from '@/shared/ui/Chip'
import { Fault } from '@/shared/ui/Fault'
import { Inline } from '@/shared/ui/Layout'
import { useUi } from '@/shared/ui/UiProvider'
import { withLocation } from '@/domain/attendance/workingDay'
import { attendanceRefusal, useAttendanceBook } from '@/domain/attendance/attendanceBook'
import { useAttendanceWrites, useAttendanceWritesPending } from '@/domain/attendance/useAttendanceServer'
import { DAY_STATUS, dayLine, flagText, minutesText, nextPunch, punchAt } from '@/domain/attendance/attendance.map'
import { dayLabel, zoneLabel } from '@/shared/lib/ist'
import { blockedBy } from '@/shared/lib/buttonProps'
import { useRefusal } from '@/shared/hooks/useRefusal'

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

  const go = () =>
    withLocation((fix, error) => {
      setWaiting(true)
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

  return (
    <Card padded bottom={16}>
      <Fault text={fault} />
      <Inline wrap gap={16}>
        <div className="flex-1 min-w-55">
          <Label>Today{t ? ` — ${dayLabel(t.day.work_on)}` : ''}</Label>
          {t ? (
            <>
              <div className="text-sm mt-1.5">
                <Chip kind={DAY_STATUS[t.day.status][1]}>{DAY_STATUS[t.day.status][0]}</Chip>{' '}
                <span>{t.day.shift_name ?? 'No shift on your roster today'}</span>
              </div>
              <div className="mt-2 text-13">{dayLine(t.day)}</div>
              {t.punches.map((p) => (
                <div className="mt-1 text-13" key={p.id}>
                  {p.direction === 'in' ? 'In' : 'Out'} at <b className="font-mono tabular-nums">{punchAt(p)} {zoneLabel()}</b>
                  {p.located ? '' : ' · no location'}
                  {flagText(p) ? <span className="text-warning-strong"> · {flagText(p)}</span> : null}
                </div>
              ))}
              {t.day.worked_minutes ? <div className="mt-1 text-13">Worked so far: {minutesText(t.day.worked_minutes)}</div> : null}
            </>
          ) : (
            <div className="mt-2 text-13">{book.noRecord ? 'Your account has no staff record, so there is no time clock for it.' : 'Today could not be read.'}</div>
          )}
        </div>
        <Inline wrap gap={9}>
          <Btn {...blockedBy(refused, !t && 'Today could not be read.')} busy={busy || waiting} onClick={go}>
            {next === 'in' ? 'Check in' : 'Check out'}
          </Btn>
          {extra}
        </Inline>
      </Inline>
      {refused && book.noRecord ? (
        <Banner tone="warning" top={12}>
          {refused}
        </Banner>
      ) : null}
    </Card>
  )
}
