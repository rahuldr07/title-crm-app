import { useEffect, useState } from 'react'
import { useSession } from '@/domain/auth/SessionProvider'
import { useTimeclock } from '@/domain/attendance/TimeclockProvider'
import { useTimeRules } from '@/domain/attendance/timeRules'
import { clockNow, mins, restCheck, shiftOf, withLocation } from '@/domain/attendance/workingDay'
import { clockedState, fromMark, fromPunches, notIn, shiftRule } from '@/domain/attendance/checkin'
import { leaveToday } from '@/domain/attendance/roster'
import { placeName, type Place } from '@/domain/attendance/place'
import { attendanceRefusal, useAttendanceBook } from '@/domain/attendance/attendanceBook'
import { useAttendanceWrites, useAttendanceWritesPending } from '@/domain/attendance/useAttendanceServer'
import { dayLine, flagText } from '@/domain/attendance/attendance.map'
import { useLeave, useLeaveTypes } from '@/domain/leave/leaveStore'
import { useGo } from '@/shared/hooks/useGo'
import { useRefusal } from '@/shared/hooks/useRefusal'
import { blockedBy } from '@/shared/lib/buttonProps'
import { now, wallNow } from '@/shared/lib/clock'
import { staffZoneName, zoneLabel } from '@/shared/lib/ist'
import { Fault } from '@/shared/ui/Fault'
import { useUi } from '@/shared/ui/UiProvider'
import { CheckinCard } from './CheckinCard'
import { useVariant } from '@/shared/lib/appearance'

const firstName = (n: string) => n.split(' ')[0] ?? n

const useFix = () => {
  const go = useGo()
  return () => go({ to: '/me/time', search: { apply: 'fix' } })
}

export function Checkin({ figures }: { figures?: boolean }) {
  const shown = useVariant() === 'reference' && figures
  return useSession().account ? <ServerCheckin figures={shown} /> : <SeedCheckin figures={shown} />
}

function SeedCheckin({ figures }: { figures?: boolean | undefined }) {
  const { me } = useSession()
  const { toast } = useUi()
  const clock = useTimeclock()
  const rules = useTimeRules()
  const away = leaveToday(useLeave(), useLeaveTypes(), me.id, now())
  const onFix = useFix()
  const [pick, setPick] = useState<Place | null>(null)
  const mark = clock.markOf(me.id)
  const at = clockNow()
  const sh = shiftOf(me)
  const rule = shiftRule(sh.from, sh.to, rules.lateGraceMins)
  const rest = mark && !mark.out ? restCheck(mark, at) : null
  const done = (title: string) => (text: string) => toast({ title, text })
  return (
    <CheckinCard
      figures={figures}
      first={firstName(me.n)}
      clock={mins(at)}
      zone="IST"
      shift={{ name: sh.n, from: sh.from, to: sh.to, rule }}
      state={mark ? clockedState(fromMark(mark, at)) : notIn(rule, mins(at))}
      inAt={mark?.in}
      outAt={mark?.out ?? undefined}
      late={mark?.late ?? 0}
      place={clock.placeToday(me.id)}
      chosen={pick ?? clock.lastPlace[me.id] ?? 'office'}
      gate={blockedBy(away && 'You are on approved leave today, so there is nothing to check in to.')}
      note={rest && !rest.ok ? <p className="text-warning-text">{rest.msg}</p> : null}
      onChoose={setPick}
      onIn={() => clock.checkIn(me.id, pick ?? clock.lastPlace[me.id] ?? 'office', done('Checked in'))}
      onOut={() => clock.checkOut(me.id, done('Checked out'))}
      onBreak={() => done('Break started')(clock.breakStart(me.id))}
      onEndBreak={() => done('Break ended')(clock.breakEnd(me.id))}
      onSwitch={(to) => {
        const blocked = clock.setPlace(me.id, to)
        toast(blocked ? { title: blocked } : { title: `Working from ${placeName(to).toLowerCase()}`, text: 'Marked for today.' })
      }}
      onFix={onFix}
    />
  )
}

const zoneClock = (d: Date | string) => new Intl.DateTimeFormat('en-GB', { timeZone: staffZoneName(), hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(typeof d === 'string' ? new Date(d) : d)

function ServerCheckin({ figures }: { figures?: boolean | undefined }) {
  const { me } = useSession()
  const book = useAttendanceBook()
  const writes = useAttendanceWrites()
  const pending = useAttendanceWritesPending()
  const { toast } = useUi()
  const onFix = useFix()
  const [fault, refuse] = useRefusal()
  const [waiting, setWaiting] = useState(false)
  const [pick, setPick] = useState<Place | null>(null)
  const [, tick] = useState(0)
  useEffect(() => {
    const id = setInterval(() => tick((n) => n + 1), 30_000)
    return () => clearInterval(id)
  }, [])
  const t = book.today
  if (!book.server || book.noRecord || !t) return null
  const at = wallNow()
  const clock = mins(zoneClock(at))
  const ws = book.shifts.find((s) => s.id === t.day.shift_id)
  const shift = ws ? { name: ws.name, from: ws.starts_at.slice(0, 5), to: ws.ends_at.slice(0, 5), rule: { start: mins(ws.starts_at), length: ws.duration_minutes, grace: book.settings?.late_grace_minutes ?? 0 } } : null
  const c = fromPunches(t.punches, at.getTime())
  const placed = t.day.location
  const chosen = pick ?? t.last_location ?? 'office'
  const ins = t.punches.filter((p) => p.direction === 'in').map((p) => p.punched_at).sort()
  const outs = t.punches.filter((p) => p.direction === 'out').map((p) => p.punched_at).sort()
  const last = [...t.punches].sort((a, b) => a.punched_at.localeCompare(b.punched_at)).at(-1)
  const flag = last ? flagText(last) : null
  const said = (out: { error: string | null; refused?: string | null }) => {
    if (!refuse(out.refused ?? null)) return false
    if (out.error) toast({ tone: 'err', title: out.error })
    return !out.error
  }
  const punch = (direction: 'in' | 'out') => {
    setWaiting(true)
    withLocation((fix, error) => {
      void writes
        .punch({ direction, location: placed ?? chosen, location_consent: fix !== null, ...(fix ? { latitude: fix.lat, longitude: fix.lng, accuracy_metres: fix.acc } : {}) })
        .then((out) => {
          setWaiting(false)
          if (!said(out)) return
          const when = out.value ? zoneClock(out.value.punched_at) : ''
          toast(`${direction === 'in' ? 'Checked in' : 'Checked out'} at ${when} ${zoneLabel()}${direction === 'in' && !placed ? ` · ${placeName(chosen)}` : ''}${fix ? '' : ` · ${error ?? 'no location'}`}`)
        })
    })
  }
  return (
    <CheckinCard
      figures={figures}
      first={firstName(me.n)}
      clock={clock}
      zone={zoneLabel()}
      shift={shift}
      state={c ? clockedState(c) : shift ? notIn(shift.rule, clock) : null}
      inAt={ins[0] ? zoneClock(ins[0]) : undefined}
      outAt={outs.at(-1) ? zoneClock(outs.at(-1) ?? '') : undefined}
      late={t.day.late_minutes}
      place={placed}
      chosen={chosen}
      gate={blockedBy(attendanceRefusal(book, 'The time clock', 'punch', 'today'))}
      busy={pending || waiting}
      note={
        <>
          <Fault text={fault} />
          {t.day.status === 'missing_punch' ? <p className="text-warning-text">{dayLine(t.day)}</p> : null}
          {flag ? <p className="text-warning-text">{`Your last ${last?.direction === 'out' ? 'check-out' : 'check-in'}: ${flag.toLowerCase()}`}</p> : null}
        </>
      }
      onChoose={setPick}
      onIn={() => punch('in')}
      onOut={() => punch('out')}
      onAgain={() => punch('in')}
      onSwitch={(to) =>
        void writes.place(t.day.work_on, to).then((out) => {
          if (said(out)) toast(`Marked as working from ${placeName(to).toLowerCase()}`)
        })
      }
      onFix={onFix}
    />
  )
}
