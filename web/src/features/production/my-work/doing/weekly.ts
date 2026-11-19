import type { QcEntry } from '@/data/quality'
import type { Person } from '@/data/types'
import { fmtDate } from '@/shared/lib/format'
import { addDays, dayDate, istDay } from '@/shared/lib/ist'
import { heldStages } from '@/domain/orders/dayLoad'
import type { EditedOrder } from '@/domain/orders/orders'
import { qcAverage } from '@/domain/quality/quality'
import type { ChartPoint } from '@/shared/ui/Chart'

export interface WeekPoint {
  from: Date
  to: Date
  avg: number | null
  n: number
  lost: number
}

const MAX_WEEKS = 12

export function weeklyAverages(rows: QcEntry[], from: Date, to: Date): WeekPoint[] {
  const weeks: WeekPoint[] = []
  for (
    let end = new Date(to);
    end >= from;
    end = new Date(end.getFullYear(), end.getMonth(), end.getDate() - 7)
  ) {
    const start = new Date(end.getFullYear(), end.getMonth(), end.getDate() - 6)
    const lo = start < from ? from : start
    const list = rows.filter((x) => x.d >= lo && x.d <= end)
    weeks.unshift({
      from: lo,
      to: end,
      avg: qcAverage(list),
      n: list.length,
      lost: list.reduce((a, x) => a + 5 - x.score, 0),
    })
    if (weeks.length >= MAX_WEEKS) break
  }
  return weeks
}

const weekTick = (d: Date) => fmtDate(d).split('/').slice(0, 2).join('/')

const checks = (n: number) => `${n} check${n === 1 ? '' : 's'}`

export const lostPoints = (weeks: WeekPoint[]): ChartPoint[] =>
  weeks.map((w) => ({
    tick: weekTick(w.to),
    value: w.n ? w.lost : null,
    heading: `${fmtDate(w.from)} – ${fmtDate(w.to)}`,
    text: !w.n ? 'no checks' : w.lost ? `${w.lost} mark${w.lost === 1 ? '' : 's'} lost across ${checks(w.n)}` : `nothing lost across ${checks(w.n)}`,
  }))

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

export function finishedThisWeek(person: Pick<Person, 'id'>, orders: readonly EditedOrder[], at: Date): { x: string; values: number[] }[] {
  const today = istDay(at)
  const back = (dayDate(today).getDay() + 6) % 7
  return Array.from({ length: back + 1 }, (_, i) => {
    const day = addDays(today, i - back)
    return { x: WEEKDAYS[dayDate(day).getDay()] ?? '', values: [heldStages(person, orders, false, day).filter((h) => h.fin).length] }
  })
}
