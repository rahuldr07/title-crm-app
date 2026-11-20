import { qcAverage } from '@/domain/quality/quality'
import { fmtDate, iso, parseUsDate } from '@/shared/lib/format'
import { addDays, dayDate } from '@/shared/lib/ist'
import { monthLabel } from './personStats'

export type Period = 'week' | 'month' | 'half'

export const PERIODS: readonly (readonly [Period, string])[] = [
  ['week', 'This week'],
  ['month', 'This month'],
  ['half', 'Last 6 months'],
]

export interface Span {
  first: string
  last: string
}

export interface PeriodWindow extends Span {
  before: Span
  beforeLabel: string
  unit: 'day' | 'week' | 'month'
}

export interface Bucket extends Span {
  label: string
}

const pad = (n: number) => String(n).padStart(2, '0')

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

const mondayOf = (day: string): string => addDays(day, -((dayDate(day).getDay() + 6) % 7))

export function shiftMonth(month: string, n: number): string {
  const index = Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7)) - 1 + n
  return `${Math.floor(index / 12)}-${pad((index % 12) + 1)}`
}

const lastOfMonth = (month: string): string => addDays(`${shiftMonth(month, 1)}-01`, -1)

const monthWord = (month: string): string => monthLabel(month).split(' ')[0] ?? month

export function periodWindow(period: Period, today: string): PeriodWindow {
  const month = today.slice(0, 7)
  if (period === 'week') {
    const first = mondayOf(today)
    return {
      first,
      last: today,
      before: { first: addDays(first, -7), last: addDays(today, -7) },
      beforeLabel: 'last week',
      unit: 'day',
    }
  }
  if (period === 'month') {
    const prev = shiftMonth(month, -1)
    const same = `${prev}-${today.slice(8, 10)}`
    const end = lastOfMonth(prev)
    return {
      first: `${month}-01`,
      last: today,
      before: { first: `${prev}-01`, last: same < end ? same : end },
      beforeLabel: monthWord(prev),
      unit: 'week',
    }
  }
  const first = `${shiftMonth(month, -5)}-01`
  return {
    first,
    last: today,
    before: { first: `${shiftMonth(month, -11)}-01`, last: addDays(first, -1) },
    beforeLabel: 'the six months before',
    unit: 'month',
  }
}

export function monthsBetween(first: string, last: string): string[] {
  const out: string[] = []
  for (let m = first.slice(0, 7); m <= last.slice(0, 7); m = shiftMonth(m, 1)) out.push(m)
  return out
}

const weekTick = (day: string): string => fmtDate(dayDate(day)).split('/').slice(0, 2).join('/')

export function bucketsOf(w: Pick<PeriodWindow, 'first' | 'last' | 'unit'>): Bucket[] {
  const out: Bucket[] = []
  if (w.unit === 'day') {
    for (let d = w.first; d <= w.last; d = addDays(d, 1))
      out.push({
        first: d,
        last: d,
        label: DAY_NAMES[dayDate(d).getDay()] ?? d,
      })
    return out
  }
  if (w.unit === 'week') {
    for (let start = mondayOf(w.first); start <= w.last; start = addDays(start, 7)) {
      const first = start < w.first ? w.first : start
      const end = addDays(start, 6)
      out.push({
        first,
        last: end > w.last ? w.last : end,
        label: weekTick(first),
      })
    }
    return out
  }
  return monthsBetween(w.first, w.last).map((m) => {
    const end = lastOfMonth(m)
    return {
      first: `${m}-01` < w.first ? w.first : `${m}-01`,
      last: end > w.last ? w.last : end,
      label: monthWord(m).slice(0, 3),
    }
  })
}

export const within = (day: string, span: Span): boolean => day >= span.first && day <= span.last

export function chunks(span: Span, most: number): [string, string][] {
  const out: [string, string][] = []
  for (let first = span.first; first <= span.last; first = addDays(first, most + 1)) {
    const end = addDays(first, most)
    out.push([first, end > span.last ? span.last : end])
  }
  return out
}

export function monthlyAverages(rows: readonly { day: string; score: number }[], months: readonly string[]): { month: string; label: string; avg: number | null; n: number }[] {
  return months.map((month) => {
    const list = rows.filter((r) => r.day.startsWith(month))
    return {
      month,
      label: monthWord(month).slice(0, 3),
      avg: qcAverage(list),
      n: list.length,
    }
  })
}

export function joinedDay(v: string | null | undefined): string | null {
  if (!v) return null
  if (!v.includes('/')) return v
  const d = parseUsDate(v)
  return Number.isNaN(d.getTime()) ? null : iso(d)
}

export function tenureText(joined: string, today: string): string {
  const months = (Number(today.slice(0, 4)) - Number(joined.slice(0, 4))) * 12 + Number(today.slice(5, 7)) - Number(joined.slice(5, 7)) - (today.slice(8, 10) < joined.slice(8, 10) ? 1 : 0)
  if (months < 1) return 'New this month'
  const years = Math.floor(months / 12)
  return years ? `With us ${years} year${years === 1 ? '' : 's'}` : `With us ${months} month${months === 1 ? '' : 's'}`
}

export function versus(now: number, before: number, label: string): string {
  const d = now - before
  return d === 0 ? `Same as ${label}` : `${Math.abs(d)} ${d > 0 ? 'more' : 'fewer'} than ${label}`
}
