import type { ChipKind } from '@/data/types'
import type { Place } from '@/domain/attendance/place'
import type { StageWork } from '@/domain/quality/quality'
import type { TimeSummary } from '@/domain/orders/desk'
import { addDays, dayDate } from '@/shared/lib/ist'
import { fmtDate, iso, r2 } from '@/shared/lib/format'

export type DayKind = 'worked' | 'in' | 'missing' | 'leave' | 'absent' | 'holiday' | 'rest' | 'ahead'

export interface DayFact {
  day: string
  kind: DayKind
  holiday: string | null
  firstIn: number | null
  lastOut: number | null
  workedMins: number
  breakMins: number
  place: Place | null
  lateMins: number
  shiftStart: number | null
  shiftSpan: number
  expectedMins: number
  leave: { name: string; weight: number } | null
}

interface Mark {
  label: string
  kind: ChipKind
}

interface DayRow {
  day: string
  title: string
  firstIn: string
  lastOut: string
  breakText: string
  hours: string
  place: Place | null
  marks: Mark[]
  workedMins: number
}

interface Tile {
  title: string
  value: number
  detail: string
  tone?: 'warn' | 'bad'
}

interface WeekBar {
  x: string
  hours: number
}

interface Hours {
  workedMins: number
  expectedToDate: number
  expectedMonth: number
  overtimeApproved: number
  overtimePending: number
}

export interface MonthCounts {
  present: number
  working: number
  home: number
  leave: number
  absent: number
  late: number
}

export interface MonthStats {
  tiles: Tile[]
  counts: MonthCounts
  hours: Hours
  weeks: WeekBar[]
  rows: DayRow[]
}

export interface Overtime {
  approved: number
  pending: number
}

export interface Output {
  orders: number
  stages: number | null
  onBudget: number | null
  timeMins: number | null
  averageMins: number | null
  byStage: { stage: string; value: number; unit: 'mins' | 'count' }[]
}

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

const worked = (k: DayKind) => k === 'worked' || k === 'in' || k === 'missing'

const present = (f: DayFact) => f.kind === 'worked' || f.kind === 'in'

const pad = (n: number) => String(n).padStart(2, '0')

const clockText = (m: number | null): string => (m === null ? '—' : `${pad(Math.floor(m / 60) % 24)}:${pad(m % 60)}`)

export const punchText = (f: Pick<DayFact, 'firstIn' | 'lastOut'>): string | null =>
  f.firstIn === null ? null : `in ${clockText(f.firstIn)} · out ${f.lastOut === null ? 'none' : clockText(f.lastOut)} IST`

export const hoursText = (m: number): string => `${Math.floor(m / 60)}h ${pad(Math.round(m % 60))}m`

const monthOf = (day: string): string => day.slice(0, 7)

export const monthLabel = (month: string): string => `${MONTH_NAMES[Number(month.slice(5, 7)) - 1] ?? ''} ${month.slice(0, 4)}`

export function monthDays(month: string): string[] {
  const first = `${month}-01`
  const out: string[] = []
  for (let d = first; monthOf(d) === month; d = addDays(d, 1)) out.push(d)
  return out
}

export function recentMonths(today: string, count: number): string[] {
  let y = Number(today.slice(0, 4))
  let m = Number(today.slice(5, 7))
  const out: string[] = []
  for (let i = 0; i < count; i++) {
    out.unshift(`${y}-${pad(m)}`)
    m -= 1
    if (m === 0) {
      m = 12
      y -= 1
    }
  }
  return out
}

const dayTitle = (day: string): string => `${DAY_NAMES[dayDate(day).getDay()] ?? ''} ${fmtDate(dayDate(day))}`

const leftEarly = (outAfterStart: number, span: number, grace: number): boolean => {
  const at = (outAfterStart + 1440) % 1440
  return at < span - grace || at > span + (1440 - span) / 2
}

function marksOf(f: DayFact, grace: number): Mark[] {
  const marks: Mark[] = []
  if (worked(f.kind)) {
    if (f.kind === 'in') marks.push({ label: 'Still in', kind: 'v' })
    if (f.kind === 'missing') marks.push({ label: 'Missing punch', kind: 'r' })
    if (f.lateMins > 0) marks.push({ label: `Late ${f.lateMins} min`, kind: 'r' })
    if (f.kind === 'worked' && f.lastOut !== null && f.shiftStart !== null && f.shiftSpan > 0 && leftEarly(f.lastOut - f.shiftStart, f.shiftSpan, grace))
      marks.push({ label: 'Left early', kind: 'r' })
    if (f.leave) marks.push({ label: `${f.leave.weight < 1 ? 'Leave, half' : 'Leave'} · ${f.leave.name}`, kind: 'b' })
  } else if (f.kind === 'leave') marks.push({ label: `Leave · ${f.leave?.name ?? 'Leave'}`, kind: 'b' })
  else if (f.kind === 'absent') {
    marks.push({ label: 'Absent', kind: 'd' })
    if (f.leave) marks.push({ label: `Leave, half · ${f.leave.name}`, kind: 'b' })
  }
  else if (f.kind === 'holiday') marks.push({ label: f.holiday ?? 'Holiday', kind: 'n' })
  else if (f.kind === 'rest') marks.push({ label: 'Weekly off', kind: 'n' })
  else marks.push({ label: 'Not in yet', kind: 'n' })
  return marks
}

const expectedOf = (f: DayFact): number => (f.kind === 'rest' || f.kind === 'holiday' ? 0 : Math.max(0, f.expectedMins * (1 - (f.leave?.weight ?? 0))))

export function monthStats(facts: readonly DayFact[], today: string, overtime: Overtime, grace: number): MonthStats {
  const gone = facts.filter((f) => f.day <= today)
  const days = gone.filter((f) => f.kind !== 'rest' && f.kind !== 'holiday' && f.kind !== 'ahead')
  const home = gone.filter((f) => present(f) && f.place === 'home').length
  const here = gone.filter(present).length
  const leave = r2(gone.reduce((a, f) => a + (f.leave?.weight ?? 0), 0))
  const absent = gone.filter((f) => f.kind === 'absent').length
  const late = gone.filter((f) => f.lateMins > 0).length
  const missing = gone.filter((f) => f.kind === 'missing').length
  const tiles: Tile[] = [
    { title: 'Days present', value: here, detail: `of ${days.length} working days so far${missing ? ` · ${missing} missing a punch` : ''}` },
    { title: 'Days at home', value: home, detail: here - home ? `${here - home} at the office` : 'counted as present' },
    { title: 'Leave', value: leave, detail: leave ? 'days taken this month' : 'none taken' },
    { title: 'Absent', value: absent, detail: absent ? 'no check-in and no leave' : 'none this month', ...(absent ? { tone: 'bad' as const } : {}) },
    { title: 'Late marks', value: late, detail: `after ${grace} min grace`, ...(late ? { tone: 'warn' as const } : {}) },
  ]
  const weeks = new Map<string, number>()
  for (const f of gone) {
    const monday = addDays(f.day, -((dayDate(f.day).getDay() + 6) % 7))
    const key = monday < `${monthOf(f.day)}-01` ? `${monthOf(f.day)}-01` : monday
    weeks.set(key, (weeks.get(key) ?? 0) + f.workedMins)
  }
  return {
    tiles,
    counts: { present: here, working: days.length, home, leave, absent, late },
    hours: {
      workedMins: gone.reduce((a, f) => a + f.workedMins, 0),
      expectedToDate: gone.filter((f) => f.kind !== 'ahead').reduce((a, f) => a + expectedOf(f), 0),
      expectedMonth: facts.reduce((a, f) => a + expectedOf(f), 0),
      overtimeApproved: overtime.approved,
      overtimePending: overtime.pending,
    },
    weeks: [...weeks].map(([start, mins]) => ({ x: fmtDate(dayDate(start)), hours: Math.round(mins / 6) / 10 })),
    rows: gone
      .map((f) => ({
        day: f.day,
        title: dayTitle(f.day),
        firstIn: clockText(f.firstIn),
        lastOut: clockText(f.lastOut),
        breakText: worked(f.kind) && f.firstIn !== null ? `${f.breakMins} min` : '—',
        hours: worked(f.kind) && f.firstIn !== null ? hoursText(f.workedMins) : '—',
        place: present(f) || f.kind === 'missing' ? f.place : null,
        marks: marksOf(f, grace),
        workedMins: f.workedMins,
      }))
      .reverse(),
  }
}

const many = (n: number, one: string, more = `${one}s`) => `${n} ${n === 1 ? one : more}`

export function monthLine(c: MonthCounts): string {
  return [
    `${c.present} of ${many(c.working, 'working day')} worked`,
    ...(c.home ? [`${c.home} from home`] : []),
    ...(c.leave ? [`${c.leave} on leave`] : []),
    ...(c.absent ? [`${c.absent} absent`] : []),
    ...(c.late ? [many(c.late, 'late mark')] : []),
  ].join(' · ')
}

export function outputFromStageWork(t: StageWork | null, today: readonly { order: string; stage: string; day: string }[] = []): Output | null {
  const day = today[0]?.day
  const items = [...(t?.items ?? []).filter((x) => !day || iso(x.d.d) < day).map((x) => ({ order: x.d.id, stage: x.st })), ...today]
  if (!items.length) return null
  const byStage = new Map<string, number>()
  items.forEach((x) => byStage.set(x.stage, (byStage.get(x.stage) ?? 0) + 1))
  return {
    orders: new Set(items.map((x) => x.order)).size,
    stages: items.length,
    onBudget: t?.items.length ? t.onBudget : null,
    timeMins: null,
    averageMins: null,
    byStage: [...byStage].map(([stage, value]) => ({ stage, value, unit: 'count' as const })),
  }
}

export function outputFromTime(t: TimeSummary): Output | null {
  if (!t.orders) return null
  const timeMins = t.seconds / 60
  return {
    orders: t.orders,
    stages: null,
    onBudget: null,
    timeMins,
    averageMins: timeMins / t.orders,
    byStage: t.stages.map(([stage, sec]) => ({ stage, value: sec / 60, unit: 'mins' as const })),
  }
}

const monthIndex = (m: string): number => Number(m.slice(0, 4)) * 12 + Number(m.slice(5, 7)) - 1

export function monthsFor(today: string, joined: string | null, most: number): string[] {
  const all = recentMonths(today, most)
  const from = joined && monthOf(joined) > (all[0] ?? '') ? monthOf(joined) : (all[0] ?? '')
  return all.filter((m) => monthIndex(m) >= monthIndex(from))
}
