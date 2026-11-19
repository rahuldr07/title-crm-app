import { HOLIDAYS } from '@/data/people'
import type { ChipKind, DayMark, Leave, LeaveType, Person } from '@/data/types'
import { placeName, type Place } from '@/domain/attendance/place'
import { restDay } from '@/domain/attendance/month'
import { mins } from '@/domain/attendance/workingDay'
import { whoName } from '@/domain/people/roster'
import { fmtDate, iso, midnight, usDate } from '@/shared/lib/format'
import { TINT, type CalCell } from '@/shared/ui/MonthCalendar'

export type AskKind = 'leave' | 'fix' | 'ot' | 'swap' | 'adv'

export const askKind = (v: string | undefined): AskKind | undefined =>
  v === 'leave' || v === 'fix' || v === 'ot' || v === 'swap' || v === 'adv' ? v : undefined

export interface PunchView {
  status: { kind: ChipKind; label: string }
  onBreak: boolean
  worked: number
  facts: [string, string][]
}

export function punchView(mark: DayMark | null, away: boolean, nowTime: string, place: Place | null = null): PunchView {
  const onBreak = !!mark?.breakIn && !mark.breakOut
  const status = !mark
    ? ({ kind: 'n', label: away ? 'On leave today' : 'Not checked in' } as const)
    : mark.out
      ? ({ kind: 'n', label: 'Checked out' } as const)
      : onBreak
        ? ({ kind: 'r', label: 'On a break' } as const)
        : ({ kind: 'v', label: 'Checked in' } as const)
  return {
    status,
    onBreak,
    worked: mark ? Math.max(0, mins(mark.out ?? nowTime) - mins(mark.in) - (mark.breakMins ?? 0)) : 0,
    facts: [
      ['In', mark?.in ?? '—'],
      ['Breaks', mark ? `${mark.breakMins ?? 0} min` : '—'],
      ['Out', mark?.out ?? '—'],
      ...(mark && place ? [['Working from', placeName(place)] as [string, string]] : []),
      ...(mark?.late ? [['Late', `${mark.late} min`] as [string, string]] : []),
    ],
  }
}

const DOTS_SHOWN = 5

const covers = (l: Leave, d: Date) => +midnight(l.from) <= +d && +midnight(l.to) >= +d

function monthGrid(month: Date): Date[] {
  const first = new Date(month.getFullYear(), month.getMonth(), 1)
  const last = new Date(month.getFullYear(), month.getMonth() + 1, 0)
  const cells = Math.ceil((last.getDate() + first.getDay()) / 7) * 7
  return Array.from({ length: cells }, (_, i) => new Date(first.getFullYear(), first.getMonth(), 1 - first.getDay() + i))
}

export function monthCells({
  month,
  today,
  picked,
  me,
  staff,
  leave,
  types,
  names,
}: {
  month: Date
  today: Date
  picked: string
  me: Pick<Person, 'id' | 'dep'>
  staff: readonly Person[]
  leave: readonly Leave[]
  types: readonly LeaveType[]
  names: boolean
}): CalCell[] {
  const seen = new Set(
    names ? staff.filter((p) => p.active !== false && (p.id === me.id || p.dep.some((d) => me.dep.includes(d)))).map((p) => p.id) : [me.id],
  )
  const taken = leave.filter((l) => l.st === 'approved' && seen.has(l.who))
  const typeOf = (k: string) => types.find((t) => t.k === k)
  return monthGrid(month).map((date) => {
    const off = restDay(date) ? [] : taken.filter((l) => covers(l, date))
    const hol = HOLIDAYS.find((h) => h.d === usDate(date))
    const said = off.map((l) => `${l.who === me.id ? 'You' : whoName(l.who)}, ${(typeOf(l.type)?.n ?? l.type).toLowerCase()}`)
    return {
      key: iso(date),
      n: date.getDate(),
      out: date.getMonth() !== month.getMonth(),
      off: date.getDay() === 0 || date.getDay() === 6,
      today: iso(date) === iso(today),
      selected: iso(date) === picked,
      label: `${fmtDate(date)}: ${said.length ? said.join('; ') : names ? 'nobody in your department is off' : 'you are not off'}${hol ? `; ${hol.n}, ${hol.opt ? 'an optional holiday' : 'a holiday'}` : ''}`,
      holiday: hol?.n,
      dots: off.slice(0, DOTS_SHOWN).map((l) => ({ key: l.id, colour: TINT[typeOf(l.type)?.c ?? 'n'] })),
    }
  })
}
