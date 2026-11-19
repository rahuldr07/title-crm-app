import { SectionHead } from '@/shared/ui/PageHead'
import { Chip } from '@/shared/ui/Chip'
import { useTimeclock } from '@/domain/attendance/TimeclockProvider'
import { useLeave } from '@/domain/leave/leaveStore'
import { shiftHours, shiftOf } from '@/domain/attendance/workingDay'
import { whoName } from '@/domain/people/roster'
import { fmtDate, iso } from '@/shared/lib/format'
import type { Person } from '@/data/types'
import { rosterDay, weekFrom } from '@/domain/attendance/roster'

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

export function MyWeek({ me, today }: { me: Person; today: Date }) {
  const clock = useTimeclock()
  useLeave()
  const hours = shiftHours(shiftOf(me))
  return (
    <>
      <SectionHead>Your next 7 days</SectionHead>
      <ol className="mb-4 grid grid-cols-[repeat(auto-fill,minmax(8.5rem,1fr))] gap-2" aria-label="Your next 7 days">
        {weekFrom(today).map((d) => {
          const day = rosterDay(me, d, clock.swaps)
          const swap = day.swap
          const detail = swap ? (swap.from === me.id ? `${whoName(swap.to)} works it` : `Covering ${whoName(swap.from)}`) : null
          return (
            <li key={iso(d)} className="grid content-start gap-1 rounded-ctl border border-border bg-surface2 p-2">
              <b className="text-13">
                {DAY_NAMES[d.getDay()]} {fmtDate(d)}
              </b>
              {day.chip ? (
                <Chip kind={day.chip}>{day.label}</Chip>
              ) : (
                <span className={day.label === 'Working' ? 'text-13 font-mono tabular-nums' : 'text-13'}>{day.label === 'Working' ? hours : day.label}</span>
              )}
              {detail ? <span className="text-13">{detail}</span> : null}
            </li>
          )
        })}
      </ol>
    </>
  )
}
