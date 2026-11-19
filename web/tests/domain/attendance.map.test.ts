import { describe, expect, it } from 'vitest'
import {
  correctionBody,
  correctionProblem,
  dayLine,
  DECISION_STATE,
  zonedInstant,
  minutesText,
  unreadNames,
  monthRange,
  monthTotals,
  nextPunch,
  overtimeProblem,
  SWAP_STATE,
  swapProblem,
  toDecide,
  weekFrom,
} from '@/domain/attendance/attendance.map'
import { settingsBody, settingsProblem, shiftBody, shiftProblem, siteProblem } from '@/domain/attendance/setup.map'
import { attendanceRefusal, NO_ATTENDANCE_CAPS } from '@/domain/attendance/attendanceBook'
import type { WireDay } from '@/domain/attendance/attendance.api'

const day = (over: Partial<WireDay> = {}): WireDay => ({
  staff_member_id: 'a',
  work_on: '2026-10-12',
  status: 'present',
  shift_id: null,
  shift_name: null,
  first_in: '2026-10-12T04:05:00Z',
  last_out: '2026-10-12T12:30:00Z',
  worked_minutes: 505,
  late_minutes: 0,
  overtime_minutes: 0,
  missing: null,
  flagged: false,
  holiday: false,
  location: null,
  ...over,
})

describe('time text', () => {
  it('writes minutes as hours and minutes', () => {
    expect(minutesText(45)).toBe('45m')
    expect(minutesText(505)).toBe('8h 25m')
    expect(minutesText(600)).toBe('10h 00m')
  })

  it('pins a typed clock time to India time on the chosen day', () => {
    expect(zonedInstant('2026-10-12', '09:30')).toBe('2026-10-12T09:30:00+05:30')
    expect(new Date(zonedInstant('2026-10-12', '09:30')).toISOString()).toBe('2026-10-12T04:00:00.000Z')
  })
})

describe('a correction', () => {
  const ok = { day: '2026-10-12', kind: 'no_punch' as const, inAt: '09:30', outAt: '18:30', reason: 'App would not open' }

  it('is for a day that has passed', () => {
    expect(correctionProblem({ ...ok, day: '2026-10-14' }, '2026-10-14')).toMatch(/already passed/)
    expect(correctionProblem(ok, '2026-10-14')).toBeNull()
  })

  it('asks only for the times the kind needs', () => {
    expect(correctionProblem({ ...ok, kind: 'missed_out', inAt: '' }, '2026-10-14')).toBeNull()
    expect(correctionProblem({ ...ok, kind: 'missed_in', outAt: 'x' }, '2026-10-14')).toBeNull()
    expect(correctionProblem({ ...ok, outAt: '' }, '2026-10-14')).toMatch(/left/)
  })

  it('refuses a leaving time before the arrival and a missing reason', () => {
    expect(correctionProblem({ ...ok, inAt: '18:30', outAt: '18:30' }, '2026-10-14')).toMatch(/after/)
    expect(correctionProblem({ ...ok, reason: '  ' }, '2026-10-14')).toMatch(/Say what happened/)
  })

  it('files an overnight shift with the leaving time on the next day', () => {
    const night = { ...ok, inAt: '22:00', outAt: '06:00' }
    expect(correctionProblem(night, '2026-10-14')).toBeNull()
    expect(correctionBody(night)).toMatchObject({ claimed_in_at: '2026-10-12T22:00:00+05:30', claimed_out_at: '2026-10-13T06:00:00+05:30' })
    expect(correctionBody({ ...ok, kind: 'missed_out', outAt: '06:00', outNextDay: true })).toMatchObject({ claimed_out_at: '2026-10-13T06:00:00+05:30' })
  })

  it('writes instants in the company zone', () => {
    expect(zonedInstant('2026-10-12', '09:30', 'UTC')).toBe('2026-10-12T09:30:00+00:00')
    expect(zonedInstant('2026-10-12', '09:30', 'Asia/Kolkata')).toBe('2026-10-12T09:30:00+05:30')
  })

  it('sends only the claimed times, as India-time instants', () => {
    expect(correctionBody({ ...ok, kind: 'missed_out' })).toEqual({
      work_on: '2026-10-12',
      kind: 'missed_out',
      claimed_out_at: '2026-10-12T18:30:00+05:30',
      reason: 'App would not open',
    })
    expect(correctionBody(ok)).toMatchObject({ claimed_in_at: '2026-10-12T09:30:00+05:30', claimed_out_at: '2026-10-12T18:30:00+05:30' })
  })
})

describe('overtime and swap requests', () => {
  it('needs a happened day, whole minutes in range and a reason', () => {
    expect(overtimeProblem({ day: '2026-10-15', minutes: '30', reason: 'x' }, '2026-10-14')).toMatch(/happened/)
    expect(overtimeProblem({ day: '2026-10-14', minutes: '0', reason: 'x' }, '2026-10-14')).toMatch(/whole minutes/)
    expect(overtimeProblem({ day: '2026-10-14', minutes: '1.5', reason: 'x' }, '2026-10-14')).toMatch(/whole minutes/)
    expect(overtimeProblem({ day: '2026-10-14', minutes: '30', reason: '' }, '2026-10-14')).toMatch(/for/)
    expect(overtimeProblem({ day: '2026-10-14', minutes: '30', reason: 'Handover' }, '2026-10-14')).toBeNull()
  })

  it('needs a cover, a day that is not past and a reason', () => {
    expect(swapProblem({ cover: '', day: '2026-10-20', reason: 'x' }, '2026-10-14')).toMatch(/who will cover/)
    expect(swapProblem({ cover: 'b', day: '2026-10-13', reason: 'x' }, '2026-10-14')).toMatch(/today or a day to come/)
    expect(swapProblem({ cover: 'b', day: '2026-10-14', reason: 'x' }, '2026-10-14')).toBeNull()
  })
})

describe('status text', () => {
  it('says who must act next on a swap', () => {
    expect(SWAP_STATE({ decision: null, cover_response: null })[0]).toBe('Waiting on cover')
    expect(SWAP_STATE({ decision: null, cover_response: 'agreed' })[0]).toBe('Waiting on manager')
    expect(SWAP_STATE({ decision: null, cover_response: 'declined' })[0]).toBe('Cover declined')
    expect(SWAP_STATE({ decision: 'approved', cover_response: 'agreed' })[0]).toBe('Approved')
    expect(DECISION_STATE('refused')[0]).toBe('Declined')
    expect(DECISION_STATE(null)[0]).toBe('Waiting')
  })

  it('counts only what the viewer may decide', () => {
    expect(toDecide([{ can_decide: true }, { can_decide: false }] as never, [{ can_decide: true }] as never, [] as never)).toBe(2)
  })

  it('punches out when on the clock and in otherwise', () => {
    expect(nextPunch(true)).toBe('out')
    expect(nextPunch(false)).toBe('in')
  })

  it('describes a day in India time', () => {
    expect(dayLine(day())).toBe('9:35 AM to 6:00 PM IST · 8h 25m')
    expect(dayLine(day({ late_minutes: 12 }))).toContain('12 min late')
    expect(dayLine(day({ status: 'missing_punch', last_out: null, missing: 'out' }))).toBe('No check-out recorded')
  })
})

describe('months and weeks', () => {
  it('bounds a month and names it', () => {
    expect(monthRange('2026-10-14')).toEqual({ first: '2026-10-01', last: '2026-10-31', label: 'October 2026' })
    expect(monthRange('2026-12-05').last).toBe('2026-12-31')
    expect(monthRange('2028-02-10').last).toBe('2028-02-29')
  })

  it('lists seven days across a month end', () => {
    expect(weekFrom('2026-10-29')).toEqual(['2026-10-29', '2026-10-30', '2026-10-31', '2026-11-01', '2026-11-02', '2026-11-03', '2026-11-04'])
  })

  it('totals days per person', () => {
    const t = monthTotals([day(), day({ work_on: '2026-10-13', late_minutes: 20, overtime_minutes: 30 }), day({ status: 'absent', worked_minutes: 0 }), day({ staff_member_id: 'b', status: 'missing_punch', worked_minutes: 0 })])
    expect(t.get('a')).toEqual({ present: 2, home: 0, late: 1, absent: 1, missing: 0, worked: 1010, overtime: 30 })
    expect(t.get('b')?.missing).toBe(1)
  })
})

describe('setup input', () => {
  it('checks a site', () => {
    expect(siteProblem({ name: '', latitude: '1', longitude: '1', radius: '250' })).toMatch(/name/)
    expect(siteProblem({ name: 'HQ', latitude: '91', longitude: '1', radius: '250' })).toMatch(/Latitude/)
    expect(siteProblem({ name: 'HQ', latitude: '12.9', longitude: '181', radius: '250' })).toMatch(/Longitude/)
    expect(siteProblem({ name: 'HQ', latitude: '12.9', longitude: '77.6', radius: '5' })).toMatch(/radius/)
    expect(siteProblem({ name: 'HQ', latitude: '12.9', longitude: '77.6', radius: '250' })).toBeNull()
  })

  it('checks a shift and builds its body', () => {
    expect(shiftProblem({ code: 'Day', name: 'Day', starts: '09:30', minutes: '540' }, false)).toMatch(/code/)
    expect(shiftProblem({ code: 'day', name: 'Day', starts: '9:30', minutes: '540' }, false)).toMatch(/hours and minutes/)
    expect(shiftProblem({ code: '', name: 'Day', starts: '09:30', minutes: '540' }, true)).toBeNull()
    expect(shiftBody({ code: 'day', name: ' Day ', starts: '09:30', minutes: '540' })).toEqual({ code: 'day', name: 'Day', starts_at: '09:30', duration_minutes: 540 })
  })

  it('turns a percentage into basis points for overtime pay', () => {
    const v = { grace: '10', otMin: '15', otCap: '1200', approval: true, rate: '200' }
    expect(settingsProblem(v)).toBeNull()
    expect(settingsBody(v).overtime_rate_bps).toBe(20000)
    expect(settingsBody({ ...v, rate: '150.5' }).overtime_rate_bps).toBe(15050)
    expect(settingsProblem({ ...v, rate: '50' })).toMatch(/between/)
    expect(settingsProblem({ ...v, grace: '-1' })).toMatch(/Grace/)
  })
})

describe('refusals', () => {
  const book = { server: true, caps: { ...NO_ATTENDANCE_CAPS, punch: true }, unread: [], noRecord: false }

  it('names the capability the server has not given', () => {
    expect(attendanceRefusal(book, 'Changing the roster', 'manage')).toMatch(/manage attendance/)
    expect(attendanceRefusal(book, 'Punching', 'punch')).toBeNull()
  })

  it('explains an account with no staff record', () => {
    expect(attendanceRefusal({ ...book, noRecord: true }, 'Punching', 'punch')).toMatch(/no staff record/)
  })

  it('turns a write off when its slice could not be read', () => {
    expect(attendanceRefusal({ ...book, caps: { ...book.caps, manage: true }, unread: ['shifts'] }, 'Changing the roster', 'manage', 'shifts')).toMatch(/could not be read/)
  })
})

describe('unreadNames', () => {
  it('names the parts that could not be read instead of printing their keys', () => {
    expect(unreadNames(['today', 'sites'])).toBe('your day, sites')
  })
})
