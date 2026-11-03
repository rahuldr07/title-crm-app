import { describe, expect, it } from 'vitest'
import type { Delivery } from '@/data/deliveries'
import { serverColumns, windowColumns } from '@/features/insight/reports/reportSeries'
import { spanDays } from '@/shared/lib/range'

const sent = (d: Date, late: boolean): Delivery => ({
  id: String(+d),
  d,
  cl: 'MGR',
  pr: 'Full search',
  slaH: 24,
  st: {},
  by: {},
  byName: {},
  hrs: 20,
  late,
})

const to = new Date(2026, 7, 3)
const week = { from: new Date(2026, 6, 28), to }
const month = { from: new Date(2026, 6, 5), to }

const book = [
  sent(new Date(2026, 7, 3, 9), false),
  sent(new Date(2026, 7, 1, 9), true),
  sent(new Date(2026, 6, 20, 9), true),
]

describe('the report columns follow the chosen window', () => {
  it('draws one column per day of the window', () => {
    expect(windowColumns(book, week)).toHaveLength(7)
    expect(windowColumns(book, month)).toHaveLength(30)
    expect(spanDays(week)).toBe(7)
  })

  it('ends on the last day of the window and starts on the first', () => {
    const days = windowColumns(book, week)
    expect(days[0]?.day).toEqual(week.from)
    expect(days[6]?.day).toEqual(to)
  })

  it('counts only what was delivered inside the window', () => {
    const count = (days: ReturnType<typeof windowColumns>) => days.reduce((n, d) => n + d.total, 0)
    expect(count(windowColumns(book, week))).toBe(2)
    expect(count(windowColumns(book, month))).toBe(3)
    expect(windowColumns(book, week).reduce((n, d) => n + d.late, 0)).toBe(1)
  })
})

describe('the server columns follow the window the server answered for', () => {
  const columns = [
    { key: 'day', label: 'Day', kind: 'text' as const },
    { key: 'received', label: 'Received', kind: 'count' as const },
    { key: 'delivered', label: 'Delivered', kind: 'count' as const },
    { key: 'late', label: 'Delivered late', kind: 'count' as const },
  ]

  it('has one column for every day from since to until, filling days the server left out', () => {
    const days = serverColumns({ columns, since: '2026-07-28', until: '2026-08-03', rows: [['2026-08-01', 4, 3, 1]] })
    expect(days).toHaveLength(7)
    expect(days.map((d) => d.total)).toEqual([0, 0, 0, 0, 3, 0, 0])
    expect(days[4]?.late).toBe(1)
  })

  it('ignores a row outside the window', () => {
    const days = serverColumns({ columns, since: '2026-08-01', until: '2026-08-03', rows: [['2026-07-01', 9, 9, 9]] })
    expect(days.map((d) => d.total)).toEqual([0, 0, 0])
  })

  it('changes length when the window changes', () => {
    const rows = [['2026-08-03', 1, 1, 0]]
    expect(serverColumns({ columns, since: '2026-07-28', until: '2026-08-03', rows })).toHaveLength(7)
    expect(serverColumns({ columns, since: '2026-07-05', until: '2026-08-03', rows })).toHaveLength(30)
  })
})
