import { describe, expect, it } from 'vitest'
import type { Leave } from '@/data/types'
import type { WireDay, WireShift } from '@/domain/attendance/attendance.api'
import { monthDays, monthsFor, monthStats, outputFromStageWork, outputFromTime, recentMonths, type DayFact } from '@/domain/stats/personStats'
import { seedDayFacts } from '@/domain/stats/statsSeed'
import { serverDayFacts } from '@/domain/stats/statsServer'
import { statsRefusal } from '@/domain/stats/statsAccess'

const fact = (day: string, over: Partial<DayFact> = {}): DayFact => ({
  day,
  kind: 'worked',
  holiday: null,
  firstIn: 540,
  lastOut: 1080,
  workedMins: 480,
  breakMins: 45,
  place: 'office',
  lateMins: 0,
  shiftStart: 540,
  shiftSpan: 540,
  expectedMins: 540,
  leave: null,
  ...over,
})

const idle = (day: string, kind: DayFact['kind'], over: Partial<DayFact> = {}) => fact(day, { kind, firstIn: null, lastOut: null, workedMins: 0, breakMins: 0, place: null, ...over })

describe('month helpers', () => {
  it('lists every day of a month and the recent months oldest first', () => {
    expect(monthDays('2026-02')).toHaveLength(28)
    expect(monthDays('2026-07').at(-1)).toBe('2026-07-31')
    expect(recentMonths('2026-02-10', 4)).toEqual(['2025-11', '2025-12', '2026-01', '2026-02'])
  })
})

describe('monthStats', () => {
  const facts: DayFact[] = [
    fact('2026-07-01'),
    fact('2026-07-02', { place: 'home', lateMins: 20, firstIn: 560 }),
    fact('2026-07-03', { lastOut: 990, workedMins: 380 }),
    idle('2026-07-04', 'rest'),
    idle('2026-07-05', 'holiday', { holiday: 'Founders day' }),
    idle('2026-07-06', 'absent'),
    idle('2026-07-07', 'leave', { leave: { name: 'Paid leave', weight: 1 } }),
    idle('2026-07-08', 'ahead'),
  ]
  const stats = monthStats(facts, '2026-07-07', { approved: 90, pending: 30 }, 10)
  const tile = (title: string) => stats.tiles.find((t) => t.title === title)

  it('counts present days with home days included, and leave, absence and late separately', () => {
    expect(tile('Days present')?.value).toBe(3)
    expect(tile('Days at home')?.value).toBe(1)
    expect(tile('Leave')?.value).toBe(1)
    expect(tile('Absent')?.value).toBe(1)
    expect(tile('Late marks')?.value).toBe(1)
    expect(tile('Days present')?.detail).toContain('of 5 working days')
  })

  it('weighs worked hours against what the schedule expects after weekly offs, holidays and leave', () => {
    expect(stats.hours.workedMins).toBe(480 + 480 + 380)
    expect(stats.hours.expectedToDate).toBe(540 * 4)
    expect(stats.hours.expectedMonth).toBe(540 * 5)
    expect(stats.hours.overtimeApproved).toBe(90)
    expect(stats.hours.overtimePending).toBe(30)
  })

  it('lists days up to today only, newest first, with the marks a reader needs', () => {
    expect(stats.rows.map((r) => r.day)).toEqual(['2026-07-07', '2026-07-06', '2026-07-05', '2026-07-04', '2026-07-03', '2026-07-02', '2026-07-01'])
    const labels = (day: string) => stats.rows.find((r) => r.day === day)?.marks.map((m) => m.label)
    expect(labels('2026-07-02')).toEqual(['Late 20 min'])
    expect(labels('2026-07-03')).toEqual(['Left early'])
    expect(labels('2026-07-04')).toEqual(['Weekly off'])
    expect(labels('2026-07-05')).toEqual(['Founders day'])
    expect(labels('2026-07-06')).toEqual(['Absent'])
    expect(labels('2026-07-07')).toEqual(['Leave · Paid leave'])
    expect(stats.rows.find((r) => r.day === '2026-07-02')?.place).toBe('home')
    expect(stats.rows.find((r) => r.day === '2026-07-01')).toMatchObject({ firstIn: '09:00', lastOut: '18:00', breakText: '45 min', hours: '8h 00m' })
  })

  it('groups hours into weeks that start on Monday or the first of the month', () => {
    expect(stats.weeks).toHaveLength(2)
    expect(stats.weeks.reduce((a, w) => a + w.hours, 0)).toBeCloseTo(1340 / 60, 1)
  })
})

describe('work output', () => {
  it('reads How I’m doing’s stage work for the seed, without claiming timed work', () => {
    const d1 = { id: 'a' }
    const d2 = { id: 'b' }
    const out = outputFromStageWork({
      onBudget: 80,
      items: [
        { d: d1, st: 'search', h: 2 },
        { d: d1, st: 'typing', h: 1 },
        { d: d2, st: 'search', h: 3 },
      ],
      stages: { search: [{ h: 2 }, { h: 3 }], typing: [{ h: 1 }] },
    } as never)
    expect(out).toMatchObject({ orders: 2, stages: 3, onBudget: 80, timeMins: null, averageMins: null })
    expect(out?.byStage).toEqual([
      { stage: 'search', value: 2, unit: 'count' },
      { stage: 'typing', value: 1, unit: 'count' },
    ])
    expect(outputFromStageWork(null)).toBeNull()
  })

  it('reads the server’s time worked summary', () => {
    expect(outputFromTime({ seconds: 7200, orders: 4, stages: [['Search', 7200]] })).toMatchObject({ orders: 4, stages: null, onBudget: null, timeMins: 120, averageMins: 30 })
    expect(outputFromTime({ seconds: 0, orders: 0, stages: [] })).toBeNull()
  })
})

describe('months offered', () => {
  it('start at the joining month and never go back more than a year', () => {
    expect(monthsFor('2026-08-10', '2026-06-20', 12)).toEqual(['2026-06', '2026-07', '2026-08'])
    expect(monthsFor('2026-08-10', '2020-01-01', 12)).toHaveLength(12)
    expect(monthsFor('2026-08-10', null, 3)).toEqual(['2026-06', '2026-07', '2026-08'])
  })
})

describe('night shifts', () => {
  const night = { from: '15:30', to: '00:30' }
  const base = {
    who: 'sr',
    joined: '',
    shift: night,
    month: '2026-07',
    today: new Date(2026, 6, 10),
    nowMins: 60,
    holidays: [],
    leave: [],
    leaveName: () => 'x',
    absences: [],
    late: [],
    places: {},
    corrected: new Set<string>(),
    todayMark: null,
    grace: 10,
    restMins: 30,
  }
  const facts = (over: object) => seedDayFacts({ ...base, ...over })
  const mark = { in: '15:40', out: null, late: 0, shift: 'us', where: '', inside: true, acc: null, breakMins: 30 }

  it('counts the hours of a shift that crosses midnight, still in or checked out', () => {
    const still = facts({ todayMark: mark }).find((f) => f.day === '2026-07-10')
    expect(still).toMatchObject({ kind: 'in', workedMins: 530 })
    const done = facts({ todayMark: { ...mark, out: '00:40' } }).find((f) => f.day === '2026-07-10')
    expect(done?.workedMins).toBe(510)
  })

  it('marks Left early on the real day and not past the shift end', () => {
    const early = facts({ todayMark: { ...mark, out: '22:00' } }).find((f) => f.day === '2026-07-10')
    const full = facts({ todayMark: { ...mark, out: '00:40' } }).find((f) => f.day === '2026-07-10')
    const labels = (f: DayFact | undefined) => (f ? monthStats([f], f.day, { approved: 0, pending: 0 }, 10).rows[0]?.marks.map((m) => m.label) ?? [] : [])
    expect(labels(early)).toContain('Left early')
    expect(labels(full)).not.toContain('Left early')
  })

  it('marks Left early for a check-out before the shift starts, and not for a late stay', () => {
    const day = { ...base, shift: { from: '09:00', to: '18:00' }, restMins: 0 }
    const at = (out: string) => seedDayFacts({ ...day, todayMark: { ...mark, in: '07:00', out } }).find((f) => f.day === '2026-07-10')
    const labels = (f: DayFact | undefined) => (f ? monthStats([f], f.day, { approved: 0, pending: 0 }, 10).rows[0]?.marks.map((m) => m.label) ?? [] : [])
    expect(labels(at('08:50'))).toContain('Left early')
    expect(labels(at('13:00'))).toContain('Left early')
    expect(labels(at('18:05'))).not.toContain('Left early')
    expect(labels(at('23:00'))).not.toContain('Left early')
  })

  it('expects the schedule net of the rest break, so a normal past day reads 100% or more', () => {
    const day = facts({}).find((f) => f.day === '2026-07-02')
    expect(day?.expectedMins).toBe(510)
    expect(day?.workedMins ?? 0).toBeGreaterThanOrEqual(510)
  })
})

describe('seed day facts', () => {
  const base = {
    who: 'us',
    joined: '01/01/2025',
    shift: { from: '09:00', to: '18:00' },
    month: '2026-07',
    today: new Date(2026, 6, 10),
    nowMins: 600,
    holidays: [{ d: '07/08/2026', n: 'Founders day', opt: false }],
    leave: [{ id: 'l1', who: 'us', type: 'pl', from: new Date(2026, 6, 6), to: new Date(2026, 6, 6), days: 1, st: 'approved' }] as unknown as Leave[],
    leaveName: () => 'Paid leave',
    absences: [{ who: 'us', d: new Date(2026, 6, 7) }],
    late: [],
    places: { '2026-07-02': 'home' as const },
    corrected: new Set<string>(),
    todayMark: null,
    grace: 10,
    restMins: 30,
  }
  const facts = seedDayFacts(base)
  const on = (day: string) => facts.find((f) => f.day === day)

  it('marks weekly offs, holidays, leave, absence and days ahead from what the seed holds', () => {
    expect(on('2026-07-05')?.kind).toBe('rest')
    expect(on('2026-07-08')).toMatchObject({ kind: 'holiday', holiday: 'Founders day' })
    expect(on('2026-07-06')?.kind).toBe('leave')
    expect(on('2026-07-07')?.kind).toBe('absent')
    expect(on('2026-07-10')?.kind).toBe('ahead')
    expect(on('2026-07-20')?.kind).toBe('ahead')
    expect(on('2026-07-02')).toMatchObject({ kind: 'worked', place: 'home' })
  })

  it('is the same every time it is read, and a correction turns an absence into a worked day', () => {
    expect(seedDayFacts(base)).toEqual(facts)
    expect(seedDayFacts({ ...base, corrected: new Set(['2026-07-07']) }).find((f) => f.day === '2026-07-07')?.kind).toBe('worked')
  })

  it('uses today’s real punches', () => {
    const live = seedDayFacts({ ...base, today: new Date(2026, 6, 9), nowMins: 780, todayMark: { in: '09:30', out: null, late: 20, shift: 'day', where: '', inside: true, acc: null, breakMins: 30 } })
    expect(live.find((f) => f.day === '2026-07-09')).toMatchObject({ kind: 'in', firstIn: 570, workedMins: 180, lateMins: 20 })
  })

  it('skips days before the person joined', () => {
    expect(seedDayFacts({ ...base, joined: '07/15/2026' }).some((f) => f.day < '2026-07-15')).toBe(false)
  })
})

describe('server day facts', () => {
  const shift = { id: 's1', duration_minutes: 510, starts_at: '09:00', ends_at: '18:00', crosses_midnight: false } as WireShift
  const day = (work_on: string, over: Partial<WireDay>): WireDay => ({
    staff_member_id: 'p',
    work_on,
    status: 'present',
    shift_id: 's1',
    shift_name: 'Day',
    first_in: null,
    last_out: null,
    worked_minutes: 0,
    late_minutes: 0,
    overtime_minutes: 0,
    missing: null,
    flagged: false,
    holiday: false,
    location: null,
    ...over,
  })
  const facts = serverDayFacts({
    today: '2026-07-10',
    holidays: { '2026-07-08': 'Founders day' },
    shifts: [shift],
    leave: [{ staff_member_id: 'p', day: '2026-07-06', leave_type_id: 'l', type_name: 'Paid leave', weight: '1.0', unpaid: 0 }],
    days: [
      day('2026-07-01', { first_in: '2026-07-01T03:30:00Z', last_out: '2026-07-01T12:30:00Z', worked_minutes: 495, location: 'home' }),
      day('2026-07-05', { status: 'rest' }),
      day('2026-07-06', { status: 'absent' }),
      day('2026-07-08', { status: 'rest', holiday: true }),
      day('2026-07-20', { status: 'upcoming' }),
    ],
  })

  it('maps punches, location, break, leave and holidays', () => {
    expect(facts[0]).toMatchObject({ kind: 'worked', place: 'home', workedMins: 495, breakMins: 45, expectedMins: 510, shiftStart: 540, shiftSpan: 540 })
    expect(facts[1]?.kind).toBe('rest')
    expect(facts[2]).toMatchObject({ kind: 'leave', leave: { name: 'Paid leave', weight: 1 } })
    expect(facts[3]).toMatchObject({ kind: 'holiday', holiday: 'Founders day', leave: null })
    expect(facts[4]?.kind).toBe('ahead')
  })
})

describe('who may read a month', () => {
  const held = (...caps: string[]) => (k: string) => caps.includes(k)
  const v = { viewerId: 'a', personId: 'b', sameDepartment: true, server: true }

  it('lets the person, an attendance reader or admin, and a lead in the same department read it', () => {
    expect(statsRefusal({ ...v, personId: 'a', can: held() })).toBeNull()
    expect(statsRefusal({ ...v, can: held('attendance.view') })).toBeNull()
    expect(statsRefusal({ ...v, can: held('people') })).toBeNull()
    expect(statsRefusal({ ...v, can: held('all') })).toBeNull()
  })

  it('refuses everyone else, naming the permission', () => {
    expect(statsRefusal({ ...v, can: held() })).toMatch(/see attendance/)
    expect(statsRefusal({ ...v, server: false, can: held('all'), sameDepartment: false })).toMatch(/not in a department you work in/)
    expect(statsRefusal({ ...v, server: false, can: held() })).toMatch(/see attendance/)
  })

  it('leaves a server lead’s departments to the server', () => {
    expect(statsRefusal({ ...v, can: held('all'), sameDepartment: false })).toBeNull()
  })
})
