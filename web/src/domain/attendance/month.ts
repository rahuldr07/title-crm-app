import { HOLIDAYS } from '@/data/people'
import { ABSENCES } from '@/data/absences'
import { currentLeave } from '@/domain/leave/leaveStore'
import { currentLedger } from './timeclock'
import { homeInMonth } from './place'
import { MONTHS, iso, midnight, parseUsDate, usDate } from '@/shared/lib/format'
import type { Attendance, Leave, Person, Regularisation } from '@/data/types'

export type MonthRow = Attendance[string][string]

const UNPAID = 'lop'

export const restDay = (d: Date): boolean => d.getDay() === 0

export const holidayOn = (d: Date) => HOLIDAYS.find((h) => !h.opt && h.d === usDate(d))

const workDay = (d: Date) => !restDay(d) && !holidayOn(d)

const daysFrom = (from: Date, to: Date): Date[] => {
  const out: Date[] = []
  const end = midnight(to).getTime()
  for (let d = midnight(from); d.getTime() <= end; d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)) out.push(d)
  return out
}

export const leaveUse = (from: Date, to: Date, half: boolean): number => {
  const n = daysFrom(from, to).filter(workDay).length
  return half ? Math.min(n, 0.5) : n
}

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

const plural = (n: number) => `${n} day${n === 1 ? '' : 's'}`

export function leaveUseText(from: Date, to: Date, used: number, whose = 'your'): string {
  const all = daysFrom(from, to)
  const off = all.filter((d) => !workDay(d)).map((d) => `${DAY_NAMES[d.getDay()]} ${d.getDate()} is ${holidayOn(d)?.n ?? `${whose} day off`}`)
  if (!off.length) return plural(used)
  return `${plural(all.length)} · ${used} working day${used === 1 ? '' : 's'}, ${off.join(', ')}`
}

const monthStart = (mn: string): Date | null => {
  const [mon, yr] = mn.split(' ')
  const m = MONTHS.indexOf(mon ?? '')
  const y = Number(yr)
  return m < 0 || !Number.isInteger(y) || y < 1 ? null : new Date(y, m, 1)
}

export const monthPrefix = (mn: string): string => {
  const start = monthStart(mn)
  return start ? iso(start).slice(0, 7) : ''
}

export function homeWorked(
  p: Pick<Person, 'id' | 'doj'>,
  mn: string,
  leave: readonly Leave[] = currentLeave(),
  corrections: readonly Regularisation[] = currentLedger().corrections,
): number {
  const prefix = monthPrefix(mn)
  const joined = p.doj ? parseUsDate(p.doj) : null
  const away = new Set(leave.filter((l) => l.who === p.id && l.st === 'approved').flatMap((l) => daysFrom(l.from, l.to).map(iso)))
  const fixed = new Set(corrections.filter((c) => c.who === p.id && c.st === 'approved').map((c) => iso(c.d)))
  const absent = new Set(ABSENCES.filter((a) => a.who === p.id && !fixed.has(iso(a.d))).map((a) => iso(a.d)))
  const worked = Object.fromEntries(
    Object.entries(currentLedger().places[p.id] ?? {}).filter(([day]) => {
      const d = midnight(new Date(`${day}T00:00:00`))
      return workDay(d) && !away.has(day) && !absent.has(day) && (!joined || Number.isNaN(joined.getTime()) || d >= joined)
    }),
  )
  return homeInMonth(worked, prefix)
}

export function payableDays(p: Pick<Person, 'doj'>, mn: string, working: number): number {
  const start = monthStart(mn)
  if (!p.doj || !start) return working
  const [m, d, y] = p.doj.split('/').map(Number)
  if (m === undefined || d === undefined || y === undefined || !m || !d || !y) return working
  const joined = y * 12 + m - 1
  const month = start.getFullYear() * 12 + start.getMonth()
  if (joined > month) return 0
  if (joined < month) return working
  const days = new Date(start.getFullYear(), start.getMonth() + 1, 0).getDate()
  return Math.max(0, Math.round((working * (days - d + 1)) / days))
}

interface LeaveDay {
  d: Date
  paid: number
  unpaid: number
}

export function leaveDays(l: Pick<Leave, 'from' | 'to' | 'type' | 'half' | 'overBalance'>): LeaveDay[] {
  const each = l.half ? 0.5 : 1
  let unpaid = l.type === UNPAID ? Infinity : (l.overBalance ?? 0)
  return daysFrom(l.from, l.to)
    .filter(workDay)
    .reverse()
    .map((d) => {
      const u = Math.min(each, unpaid)
      unpaid -= u
      return { d, paid: each - u, unpaid: u }
    })
    .reverse()
}

export function monthSoFar(p: Pick<Person, 'id' | 'doj'>, at: Date): { present: number; working: number; lop: number } {
  const start = new Date(at.getFullYear(), at.getMonth(), 1)
  const joined = p.doj ? parseUsDate(p.doj) : null
  const working = daysFrom(start, at).filter((d) => !restDay(d) && (!joined || Number.isNaN(joined.getTime()) || d >= joined)).length
  const from = iso(start)
  const through = iso(midnight(at))
  const within = (d: Date) => iso(d) >= from && iso(d) <= through
  const away = new Set<string>()
  let paidLeave = 0
  let lop = 0
  for (const l of currentLeave()) {
    if (l.who !== p.id || l.st !== 'approved') continue
    for (const x of leaveDays(l)) {
      if (!within(x.d)) continue
      away.add(iso(x.d))
      paidLeave += x.paid
      lop += x.unpaid
    }
  }
  const worked = new Set(currentLedger().corrections.filter((c) => c.who === p.id && c.st === 'approved').map((c) => iso(c.d)))
  lop += ABSENCES.filter((a) => a.who === p.id && within(a.d) && !away.has(iso(a.d)) && !worked.has(iso(a.d))).length
  return { present: Math.max(0, working - paidLeave - lop), working, lop }
}

export function liveRow(
  p: Pick<Person, 'id' | 'doj'>,
  mn: string,
  leave: readonly Leave[] = currentLeave(),
  corrections: readonly Regularisation[] = currentLedger().corrections,
): MonthRow | null {
  const start = monthStart(mn)
  if (!start) return null
  const all = daysFrom(start, new Date(start.getFullYear(), start.getMonth() + 1, 0))
  const inMonth = (d: Date) => d.getFullYear() === start.getFullYear() && d.getMonth() === start.getMonth()
  const working = all.filter((d) => !restDay(d)).length
  const away = new Set<string>()
  let paidLeave = 0
  let lop = 0
  for (const l of leave) {
    if (l.who !== p.id || l.st !== 'approved') continue
    for (const x of leaveDays(l)) {
      if (!inMonth(x.d)) continue
      away.add(iso(x.d))
      paidLeave += x.paid
      lop += x.unpaid
    }
  }
  const worked = new Set(corrections.filter((c) => c.who === p.id && c.st === 'approved').map((c) => iso(c.d)))
  lop += ABSENCES.filter((a) => a.who === p.id && inMonth(a.d) && !away.has(iso(a.d)) && !worked.has(iso(a.d))).length
  const payable = payableDays(p, mn, working)
  return {
    days: all.length,
    working,
    hol: all.filter((d) => !restDay(d) && holidayOn(d)).length,
    lop,
    paidLeave,
    payable,
    joined: payable > 0 && payable < working,
    present: Math.max(0, payable - paidLeave - lop),
  }
}
