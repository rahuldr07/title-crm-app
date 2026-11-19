import { useMemo } from 'react'
import { HOLIDAYS } from '@/data/people'
import { ABSENCES } from '@/data/absences'
import type { Person } from '@/data/types'
import { useTimeclock } from '@/domain/attendance/TimeclockProvider'
import { useTimeRules } from '@/domain/attendance/timeRules'
import { clockNow, mins, shiftOf } from '@/domain/attendance/workingDay'
import { useLeave, useLeaveTypes } from '@/domain/leave/leaveStore'
import { monthDays, monthLabel, monthStats, outputFromStageWork } from '@/domain/stats/personStats'
import { seedDayFacts } from '@/domain/stats/statsSeed'
import { now } from '@/shared/lib/clock'
import { dayDate } from '@/shared/lib/ist'
import { iso, midnight, parseUsDate, toIst } from '@/shared/lib/format'
import { useStageWork } from '@/shared/hooks/useStageWork'
import { OutputCard, StatsView } from '@/shared/ui/stats/StatsView'

function SeedOutput({ person, month }: { person: Person; month: string }) {
  const days = monthDays(month)
  const work = useStageWork({ from: dayDate(days[0] ?? `${month}-01`), to: dayDate(days.at(-1) ?? `${month}-01`) })
  return <OutputCard output={outputFromStageWork(work.people[person.n] ?? null)} />
}

export function SeedStats({ person, month }: { person: Person; month: string }) {
  const clock = useTimeclock()
  const leave = useLeave()
  const types = useLeaveTypes()
  const { lateGraceMins, restMins } = useTimeRules()
  const todayKey = iso(midnight(toIst(now())))
  const mark = clock.markOf(person.id)
  const stats = useMemo(() => {
    const facts = seedDayFacts({
      who: person.id,
      joined: person.doj,
      shift: shiftOf(person),
      month,
      today: dayDate(todayKey),
      nowMins: mins(clockNow()),
      holidays: HOLIDAYS,
      leave,
      leaveName: (k) => types.find((t) => t.k === k)?.n ?? k,
      absences: ABSENCES,
      late: clock.late,
      places: clock.places[person.id] ?? {},
      corrected: new Set(clock.corrections.filter((c) => c.who === person.id && c.st === 'approved').map((c) => iso(c.d))),
      todayMark: mark,
      grace: lateGraceMins,
      restMins,
    })
    const mine = clock.overtime.filter((o) => o.who === person.id && iso(parseUsDate(o.d)).startsWith(month))
    const sum = (st: string) => mine.filter((o) => o.st === st).reduce((a, o) => a + o.mins, 0)
    return monthStats(facts, todayKey, { approved: sum('approved'), pending: sum('pending') }, lateGraceMins)
  }, [person, month, todayKey, clock.late, clock.places, clock.corrections, clock.overtime, leave, types, mark, lateGraceMins, restMins])
  return <StatsView stats={stats} zone="IST" label={monthLabel(month)} output={<SeedOutput person={person} month={month} />} />
}
