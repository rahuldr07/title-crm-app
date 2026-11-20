import { useMemo } from 'react'
import { HOLIDAYS } from '@/data/people'
import { ABSENCES } from '@/data/absences'
import type { Person } from '@/data/types'
import { useAttendanceBook } from '@/domain/attendance/attendanceBook'
import { useTimeclock } from '@/domain/attendance/TimeclockProvider'
import { useTimeRules } from '@/domain/attendance/timeRules'
import { useDaysIn } from '@/domain/attendance/useAttendanceServer'
import { clockNow, mins, shiftOf } from '@/domain/attendance/workingDay'
import { useLeave, useLeaveTypes } from '@/domain/leave/leaveStore'
import { useLeaveDays } from '@/domain/leave/useLeaveServer'
import { useSlaBook } from '@/domain/sla/slaBook'
import { refusalOf } from '@/shared/lib/errors'
import type { DayFact } from '@/domain/stats/personStats'
import { chunks, within } from '@/domain/stats/profile'
import { seedDayFacts } from '@/domain/stats/statsSeed'
import { serverDayFacts } from '@/domain/stats/statsServer'
import { now } from '@/shared/lib/clock'
import { iso, midnight, toIst } from '@/shared/lib/format'
import { dayDate } from '@/shared/lib/ist'

const MOST_DAYS = 60

export const seedToday = (): string => iso(midnight(toIst(now())))

export function useSeedDayFacts(person: Person | undefined, months: readonly string[]): { facts: DayFact[]; grace: number } {
  const clock = useTimeclock()
  const leave = useLeave()
  const types = useLeaveTypes()
  const { lateGraceMins, restMins } = useTimeRules()
  const todayKey = seedToday()
  const mark = person ? clock.markOf(person.id) : null
  const key = months.join(',')
  const facts = useMemo(() => {
    if (!person) return []
    const corrected = new Set(clock.corrections.filter((c) => c.who === person.id && c.st === 'approved').map((c) => iso(c.d)))
    return key.split(',').flatMap((month) =>
      seedDayFacts({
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
        corrected,
        todayMark: mark,
        grace: lateGraceMins,
        restMins,
      }),
    )
  }, [person, key, todayKey, clock.late, clock.places, clock.corrections, leave, types, mark, lateGraceMins, restMins])
  return { facts, grace: lateGraceMins }
}

export function useServerDayFacts(staffId: string | null, first: string, last: string, today: string, enabled: boolean) {
  const book = useAttendanceBook()
  const sla = useSlaBook()
  const on = enabled && !!staffId
  const days = useDaysIn(chunks({ first, last }, MOST_DAYS), on, staffId ?? undefined)
  const leave = useLeaveDays(first, last, on, staffId ?? '')
  const holidays = Object.fromEntries(sla.holidays.filter((h) => h.calendar === 'staff').map((h) => [h.day, h.name]))
  const facts = days.data
    ? serverDayFacts({
        days: days.data,
        leave: leave.data ?? [],
        shifts: book.shifts,
        today,
        holidays,
      }).filter((f) => within(f.day, { first, last }))
    : null
  return {
    facts,
    pending: on && (days.isPending || leave.isPending),
    failed: days.isError && !refusalOf(days.error),
    refused: refusalOf(days.error),
    grace: book.settings?.late_grace_minutes ?? 0,
  }
}
