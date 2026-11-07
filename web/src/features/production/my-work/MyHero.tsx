import type { ReactNode } from 'react'
import { Hero } from '@/shared/ui/Kpi'
import { Zone } from '@/shared/ui/Zone'
import { hm, worked, type RestState } from '@/domain/attendance/workingDay'
import { fmtDate } from '@/shared/lib/format'
import { now } from '@/shared/lib/clock'
import type { DayMark, Shift } from '@/data/types'

export function MyHero({
  shift,
  mark,
  rest,
  local,
  away = null,
  actions,
}: {
  shift: Shift
  mark: DayMark | null
  rest: RestState | null
  local: boolean
  away?: string | null
  actions: ReactNode
}) {
  const today = `Today, ${fmtDate(now())}`
  const state = !local ? today : away && !mark ? `${today} · ${away}` : mark ? `${today} · in at ${mark.in} IST${mark.out ? ' · day complete' : ''}` : `${today} · not checked in`
  return (
    <Hero
      title={state}
      text={
        local ? (
          <>
            {shift.n} · {shift.from}–{shift.to} <Zone z="IST" />
            {mark?.out ? ` · ${hm(worked(mark))} worked` : ''}
            {mark?.late ? ` · ${mark.late} minutes late` : ''}
            {mark ? ` · ${mark.where}${mark.acc ? `, accurate to ${mark.acc} m` : ''}` : ' · check-in reads your location'}
            {mark?.breakMins ? ` · break ${mark.breakMins} minutes${mark.breakIn && !mark.breakOut ? ', on a break now' : ''}` : ''}
            {rest ? ` · ${rest.ok ? 'rest break taken' : 'no rest break yet'}: ${rest.msg}` : ''}
          </>
        ) : null
      }
      actions={actions}
    />
  )
}
