import { useState, type ReactNode } from 'react'
import { Banner } from '@/shared/ui/Banner'
import { Btn } from '@/shared/ui/Button'
import { Fault } from '@/shared/ui/Fault'
import { useUi } from '@/shared/ui/UiProvider'
import { withLocation } from '@/domain/attendance/workingDay'
import { attendanceRefusal, useAttendanceBook } from '@/domain/attendance/attendanceBook'
import { useAttendanceWrites, useAttendanceWritesPending } from '@/domain/attendance/useAttendanceServer'
import { DAY_STATUS, dayLine, flagText, minutesText, nextPunch, punchAt } from '@/domain/attendance/attendance.map'
import { dayLabel, zoneLabel } from '@/shared/lib/ist'
import { blockedBy } from '@/shared/lib/buttonProps'
import { useRefusal } from '@/shared/hooks/useRefusal'
import { placeName, type Place } from '@/domain/attendance/place'
import { PunchClock, PunchLine } from './PunchClock'
import { PlacePick, PlaceSwitch } from './PlacePick'

export function PunchCard({ extra, quiet }: { extra?: ReactNode; quiet?: boolean }) {
  const book = useAttendanceBook()
  const writes = useAttendanceWrites()
  const busy = useAttendanceWritesPending()
  const { toast } = useUi()
  const [waiting, setWaiting] = useState(false)
  const [fault, refuse] = useRefusal()
  const [pick, setPick] = useState<Place | null>(null)
  const refused = attendanceRefusal(book, 'The time clock', 'punch', 'today')
  const t = book.today
  const next = nextPunch(t?.on_the_clock ?? false)
  const placed = t?.day.location ?? null
  const chosen = pick ?? t?.last_location ?? 'office'

  const go = () => {
    setWaiting(true)
    withLocation((fix, error) => {
      void writes
        .punch({
          direction: next,
          location: placed ?? chosen,
          location_consent: fix !== null,
          ...(fix ? { latitude: fix.lat, longitude: fix.lng, accuracy_metres: fix.acc } : {}),
        })
        .then((out) => {
          setWaiting(false)
          if (!refuse(out.refused ?? null)) return
          if (out.error) return toast({ tone: 'err', title: out.error })
          const when = out.value ? punchAt(out.value) : ''
          toast(`${next === 'in' ? 'Checked in' : 'Checked out'} at ${when} ${zoneLabel()}${next === 'in' && !placed ? ` · ${placeName(chosen)}` : ''}${fix ? '' : ` · ${error ?? 'no location'}`}`)
        })
    })
  }

  const said = !t ? (!book.noRecord ? 'Today could not be read.' : refused ? null : 'Your account has no staff record, so there is no time clock for it.') : t.day.status === 'missing_punch' ? dayLine(t.day) : null

  const status = t ? { kind: DAY_STATUS[t.day.status][1], label: DAY_STATUS[t.day.status][0] } : { kind: 'n' as const, label: book.noRecord ? 'No time clock' : 'Not read' }
  const punch = (
    <Btn size={quiet ? 'md' : 'lg'} variant={quiet ? 'secondary' : 'primary'} {...blockedBy(refused, !t && 'Today could not be read.')} busy={busy || waiting} onClick={go}>
      {next === 'in' ? 'Check in' : 'Check out'}
    </Btn>
  )
  const switchTo = (to: Place) =>
    void writes.place(t?.day.work_on ?? '', to).then((out) => {
      if (!refuse(out.refused ?? null)) return
      if (out.error) return toast({ tone: 'err', title: out.error })
      toast(`Marked as working from ${placeName(to).toLowerCase()}`)
    })
  const where =
    t && placed ? (
      <PlaceSwitch place={placed} busy={busy} onSwitch={switchTo} />
    ) : t && next === 'in' ? (
      <PlacePick value={chosen} onChange={setPick} />
    ) : null
  if (quiet)
    return (
      <PunchLine
        status={status}
        figure={t ? `${minutesText(t.day.worked_minutes)} worked today${placed ? ` · ${placeName(placed)}` : ''}` : ''}
        action={
          <>
            {where}
            {punch}
          </>
        }
      >
        {fault ? <Fault text={fault} /> : null}
        {said ? <p className="m-0 mt-3 text-13">{said}</p> : null}
      </PunchLine>
    )

  return (
    <div className="mb-4">
      <PunchClock
        status={status}
        shift={t ? `${t.day.shift_name ?? 'No shift on your roster today'} · ${dayLabel(t.day.work_on)}` : 'Today'}
        figure={t ? minutesText(t.day.worked_minutes) : '—'}
        {...(t ? { unit: 'worked' } : {})}
        zone={zoneLabel()}
        facts={[
          ...(t?.punches ?? []).map((p) => {
            const flag = flagText(p) ?? (p.located ? null : 'No location')
            return [p.direction === 'in' ? 'In' : 'Out', `${punchAt(p)}${flag ? ` · ${flag.charAt(0).toLowerCase()}${flag.slice(1)}` : ''}`] as const
          }),
          ...(placed ? [['Working from', placeName(placed)] as const] : []),
          ...(t?.day.late_minutes ? [['Late', `${t.day.late_minutes} min`] as const] : []),
        ]}
        actions={
          <>
            {where}
            {punch}
            {extra}
          </>
        }
      >
        {fault || said || (refused && book.noRecord) ? (
          <>
            <Fault text={fault} />
            {said ? <p>{said}</p> : null}
            {refused && book.noRecord ? <Banner tone="warning">{refused}</Banner> : null}
          </>
        ) : null}
      </PunchClock>
    </div>
  )
}
