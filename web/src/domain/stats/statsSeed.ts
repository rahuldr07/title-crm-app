import type { DayMark, Holiday, Leave, LateMark, Shift } from '@/data/types'
import { leaveDays, restDay } from '@/domain/attendance/month'
import type { Place } from '@/domain/attendance/place'
import { mins } from '@/domain/attendance/workingDay'
import { iso, parseUsDate, usDate } from '@/shared/lib/format'
import { dayDate } from '@/shared/lib/ist'
import { monthDays, type DayFact } from './personStats'

export interface SeedInputs {
  who: string
  joined: string
  shift: Pick<Shift, 'from' | 'to'>
  month: string
  today: Date
  nowMins: number
  holidays: readonly Holiday[]
  leave: readonly Leave[]
  leaveName: (kind: string) => string
  absences: readonly { who: string; d: Date }[]
  late: readonly LateMark[]
  places: Readonly<Record<string, Place>>
  corrected: ReadonlySet<string>
  todayMark: DayMark | null
  grace: number
  restMins: number
}

const spread = (key: string, range: number): number => {
  let h = 0
  for (const c of key) h = (h * 31 + c.charCodeAt(0)) % 100003
  return h % range
}

export function seedDayFacts(i: SeedInputs): DayFact[] {
  const todayKey = iso(i.today)
  const joined = i.joined ? parseUsDate(i.joined) : null
  const start = mins(i.shift.from)
  const end = mins(i.shift.to)
  const span = (end - start + 1440) % 1440 || 1440
  const expected = Math.max(0, span - i.restMins)
  const away = new Map<string, { name: string; weight: number }>()
  for (const l of i.leave) {
    if (l.who !== i.who || l.st !== 'approved') continue
    for (const x of leaveDays(l)) away.set(iso(x.d), { name: i.leaveName(l.type), weight: x.paid + x.unpaid })
  }
  return monthDays(i.month)
    .filter((day) => !joined || Number.isNaN(joined.getTime()) || dayDate(day) >= joined)
    .map((day): DayFact => {
      const date = dayDate(day)
      const holiday = i.holidays.find((h) => !h.opt && h.d === usDate(date))?.n ?? null
      const leave = away.get(day) ?? null
      const base: DayFact = { day, kind: 'ahead', holiday, firstIn: null, lastOut: null, workedMins: 0, breakMins: 0, place: null, lateMins: 0, shiftStart: start, shiftSpan: span, expectedMins: expected, leave }
      if (restDay(date)) return { ...base, kind: 'rest', leave: null }
      if (holiday) return { ...base, kind: 'holiday', leave: null }
      if (day > todayKey) return base
      if (leave && leave.weight >= 1) return { ...base, kind: 'leave' }
      const mark = day === todayKey ? i.todayMark : null
      if (day === todayKey && !mark) return base
      if (mark) {
        const out = mark.out ? mins(mark.out) : null
        const breakMins = mark.breakMins ?? 0
        const inAt = mins(mark.in)
        const until = out ?? i.nowMins
        const elapsed = (until - inAt + 1440) % 1440
        return {
          ...base,
          kind: out === null ? 'in' : 'worked',
          firstIn: inAt,
          lastOut: out,
          breakMins,
          workedMins: Math.max(0, elapsed - breakMins),
          place: i.places[day] ?? 'office',
          lateMins: mark.late,
        }
      }
      const corrected = i.corrected.has(day)
      if (!corrected && !leave && i.absences.some((a) => a.who === i.who && iso(a.d) === day)) return { ...base, kind: 'absent' }
      const mark2 = i.late.find((x) => x.who === i.who && iso(x.d) === day)
      const key = `${i.who}${day}`
      const firstIn = mark2 ? mins(mark2.at) : start + spread(`${key}in`, i.grace + 1)
      const breakMins = 30 + spread(`${key}break`, 16)
      const leaves = firstIn + expected + breakMins + spread(`${key}out`, 21)
      const lastOut = leaves % 1440
      return {
        ...base,
        kind: 'worked',
        firstIn,
        lastOut,
        breakMins,
        workedMins: Math.max(0, leaves - firstIn - breakMins),
        place: i.places[day] ?? 'office',
        lateMins: mark2?.mins ?? 0,
      }
    })
}
