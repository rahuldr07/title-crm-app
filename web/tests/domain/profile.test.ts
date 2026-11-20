import { describe, expect, it } from 'vitest'
import { bucketsOf, chunks, joinedDay, monthlyAverages, monthsBetween, periodWindow, shiftMonth, tenureText, versus, within } from '@/domain/stats/profile'

describe('profile periods', () => {
  it('reads this week from Monday and compares it with the same days last week', () => {
    const w = periodWindow('week', '2026-08-05')
    expect(w).toMatchObject({
      first: '2026-08-03',
      last: '2026-08-05',
      before: { first: '2026-07-27', last: '2026-07-29' },
      unit: 'day',
    })
    expect(bucketsOf(w).map((b) => b.label)).toEqual(['Mon', 'Tue', 'Wed'])
  })

  it('reads this month from the 1st and compares it with the same days of the month before', () => {
    const w = periodWindow('month', '2026-03-31')
    expect(w).toMatchObject({
      first: '2026-03-01',
      last: '2026-03-31',
      before: { first: '2026-02-01', last: '2026-02-28' },
      beforeLabel: 'February',
      unit: 'week',
    })
    const weeks = bucketsOf(w)
    expect(weeks[0]).toMatchObject({ first: '2026-03-01', last: '2026-03-01' })
    expect(weeks.at(-1)).toMatchObject({
      first: '2026-03-30',
      last: '2026-03-31',
    })
  })

  it('reads the last six months across a year end, by month', () => {
    const w = periodWindow('half', '2026-02-10')
    expect(w).toMatchObject({
      first: '2025-09-01',
      before: { first: '2025-03-01', last: '2025-08-31' },
      unit: 'month',
    })
    expect(bucketsOf(w).map((b) => b.label)).toEqual(['Sep', 'Oct', 'Nov', 'Dec', 'Jan', 'Feb'])
    expect(bucketsOf(w).at(-1)).toMatchObject({
      first: '2026-02-01',
      last: '2026-02-10',
    })
    expect(shiftMonth('2026-01', -1)).toBe('2025-12')
    expect(monthsBetween('2025-11-20', '2026-01-02')).toEqual(['2025-11', '2025-12', '2026-01'])
    expect(within('2025-12-31', { first: '2025-12-01', last: '2025-12-31' })).toBe(true)
  })

  it('splits a long range into reads the server accepts', () => {
    expect(chunks({ first: '2026-01-01', last: '2026-03-15' }, 30)).toEqual([
      ['2026-01-01', '2026-01-31'],
      ['2026-02-01', '2026-03-03'],
      ['2026-03-04', '2026-03-15'],
    ])
  })
})

describe('profile figures', () => {
  it('averages the scores of each month and leaves a month with none empty', () => {
    const rows = [
      { day: '2026-06-02', score: 4 },
      { day: '2026-06-20', score: 5 },
      { day: '2026-08-01', score: 3 },
    ]
    expect(monthlyAverages(rows, ['2026-06', '2026-07', '2026-08'])).toEqual([
      { month: '2026-06', label: 'Jun', avg: 4.5, n: 2 },
      { month: '2026-07', label: 'Jul', avg: null, n: 0 },
      { month: '2026-08', label: 'Aug', avg: 3, n: 1 },
    ])
  })

  it('words how long someone has been with the company', () => {
    expect(joinedDay('11/12/2024')).toBe('2024-11-12')
    expect(joinedDay('2025-01-04')).toBe('2025-01-04')
    expect(joinedDay('')).toBeNull()
    expect(tenureText('2024-11-12', '2026-08-03')).toBe('With us 1 year')
    expect(tenureText('2026-03-04', '2026-08-03')).toBe('With us 4 months')
    expect(tenureText('2026-07-20', '2026-08-03')).toBe('New this month')
  })

  it('compares a count with the period before', () => {
    expect(versus(12, 9, 'July')).toBe('3 more than July')
    expect(versus(4, 9, 'last week')).toBe('5 fewer than last week')
    expect(versus(2, 2, 'July')).toBe('Same as July')
  })
})
