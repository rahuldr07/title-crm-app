import type { ReactNode } from 'react'
import { Hero } from '@/shared/ui/Kpi'
import { Zone } from '@/shared/ui/Zone'
import { hm, worked, type RestState } from '@/domain/attendance/workingDay'
import { fmtDate } from '@/shared/lib/format'
import { now } from '@/shared/lib/clock'
import type { DayLoad } from '@/domain/orders/dayLoad'
import type { DayMark, Shift } from '@/data/types'

export function MyHero({
  open,
  late,
  shift,
  mark,
  rest,
  local,
  away = null,
  actions,
}: {
  open: DayLoad['items']
  late: number
  shift: Shift
  mark: DayMark | null
  rest: RestState | null
  local: boolean
  away?: string | null
  actions: ReactNode
}) {
  const first = open[0]
  return (
    <Hero
      eyebrow={
        <>
          Today, {fmtDate(now())}
          {!local ? null : away && !mark ? (
            ` · ${away}`
          ) : mark ? (
            <>
              {' · In at '}
              {mark.in} <Zone z="IST" />
              {mark.out ? ' · day complete' : ' · still working'}
            </>
          ) : (
            ' · not checked in'
          )}
        </>
      }
      title={first ? `${open.length} on your desk. Start with ${first.o.id}.` : 'Your queue is clear.'}
      text={
        <>
          {late
            ? `${late} of them ${late === 1 ? 'is' : 'are'} past an internal checkpoint, marked in the queue below.`
            : first
              ? 'Nothing is past an internal checkpoint.'
              : 'New work appears here the moment it is assigned to you.'}
          {local ? (
            <>
              <br />
              {shift.n} · {shift.from}–{shift.to} <Zone z="IST" />
              {mark?.out ? ` · ${hm(worked(mark))} worked` : ''}
              {mark?.late ? ` · ${mark.late} minutes late` : ''}
              {mark
                ? ` · ${mark.where}${mark.acc ? `, accurate to ${mark.acc} m` : ''}`
                : ' · checking in asks the browser where you are'}
              {mark?.breakMins
                ? ` · break ${mark.breakMins} minutes${mark.breakIn && !mark.breakOut ? ', on a break now' : ''}`
                : ''}
              {rest ? ` · ${rest.ok ? 'rest break taken' : 'no rest break yet'}: ${rest.msg}` : ''}
            </>
          ) : null}
        </>
      }
      actions={actions}
    />
  )
}
