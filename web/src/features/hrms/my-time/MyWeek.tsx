import { SectionHead } from '@/shared/ui/PageHead'
import { Note } from '@/shared/ui/Layout'
import { cx } from '@/shared/ui/style'
import { useTimeclock } from '@/domain/attendance/TimeclockProvider'
import { useLeave } from '@/domain/leave/leaveStore'
import { shiftHours, shiftOf } from '@/domain/attendance/workingDay'
import { whoName } from '@/domain/people/roster'
import { fmtDate, iso } from '@/shared/lib/format'
import type { Person } from '@/data/types'
import { rosterDay, weekFrom } from '@/domain/attendance/roster'

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

const WORD: Record<string, string> = { Rest: 'Off', Working: '' }

export function MyWeek({ me, today }: { me: Person; today: Date }) {
  const clock = useTimeclock()
  useLeave()
  const shift = shiftOf(me)
  const days = weekFrom(today).map((d) => ({ d, day: rosterDay(me, d, clock.swaps) }))
  const swaps = days.flatMap(({ d, day }) =>
    day.swap ? [`${DAY_NAMES[d.getDay()]} ${d.getDate()}: ${day.swap.from === me.id ? `${whoName(day.swap.to)} works your shift` : `you cover ${whoName(day.swap.from)}`}`] : [],
  )
  return (
    <>
      <SectionHead>Your next 7 days</SectionHead>
      <ol className="grid grid-cols-7 gap-1.5" aria-label="Your next 7 days">
        {days.map(({ d, day }) => {
          const word = WORD[day.label] ?? day.label
          const tint = day.chip === 'r' || day.chip === 'n'
          return (
            <li
              key={iso(d)}
              aria-label={`${DAY_NAMES[d.getDay()]} ${fmtDate(d)}: ${word || shift.from}`}
              className={cx('grid min-w-0 justify-items-center gap-0.5 rounded-ctl px-1 py-2 text-center', tint ? 'bg-info-soft text-info-text' : day.label === 'Rest' ? 'bg-surface3' : 'bg-surface2')}
            >
              <span className={cx('text-13', !tint && 'text-ink2')}>{DAY_NAMES[d.getDay()]}</span>
              <b className="text-lg font-semibold tabular-nums">{d.getDate()}</b>
              <span className="w-full truncate text-13 tabular-nums">{word || shift.from}</span>
            </li>
          )
        })}
      </ol>
      <Note top={8}>
        All shifts {shiftHours(shift)}
        {swaps.length ? ` · ${swaps.join(' · ')}` : ''}
      </Note>
    </>
  )
}
