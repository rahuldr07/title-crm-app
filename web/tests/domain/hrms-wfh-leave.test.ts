import { describe, expect, it } from 'vitest'
import { checkIn, currentLedger, decideCorrection, requestCorrection, setPlace } from '@/domain/attendance/timeclock'
import { homeWorked, monthPrefix } from '@/domain/attendance/month'
import { homeInMonth } from '@/domain/attendance/place'
import { monthTotals } from '@/domain/attendance/attendance.map'
import { daysPerMonthOf, leaveBalance } from '@/domain/leave/balance'
import { currentLeaveRates, currentLeavePolicy, setLeavePolicy, setLeaveRate } from '@/domain/leave/leaveStore'
import { now } from '@/shared/lib/clock'
import { iso, toIst } from '@/shared/lib/format'
import type { Leave } from '@/data/types'
import type { WireDay } from '@/domain/attendance/attendance.api'

const STAFF = { id: 'us', r: 'staff' }
const OTHER = { id: 'sm', r: 'staff' }
const ADMIN = { id: 'ad', r: 'admin' }
const month = now().getMonth() + 1

describe('seed leave accrual', () => {
  it('earns Casual leave at the company figure each month, one day by default', () => {
    expect(leaveBalance('us').cl?.earned).toBe(Math.round(currentLeavePolicy().daysPerMonth * month))
    expect(leaveBalance('us').cl?.annual).toBe(currentLeavePolicy().daysPerMonth * 12)
    expect(currentLeavePolicy().daysPerMonth).toBe(1)
  })

  it('follows a person’s own figure and goes back to the default when it is cleared', () => {
    expect(setLeaveRate(ADMIN, 'us', 2.5)).toBeNull()
    expect(daysPerMonthOf('us')).toBe(2.5)
    expect(leaveBalance('us').cl?.earned).toBe(Math.round(2.5 * month))
    expect(daysPerMonthOf('sm')).toBe(currentLeavePolicy().daysPerMonth)
    expect(setLeaveRate(ADMIN, 'us', null)).toBeNull()
    expect(currentLeaveRates().us).toBeUndefined()
    expect(daysPerMonthOf('us')).toBe(currentLeavePolicy().daysPerMonth)
  })

  it('moves everyone on the default and refuses what is not in steps of 0.5', () => {
    expect(setLeavePolicy(ADMIN, 'daysPerMonth', 2)).toBeNull()
    expect(leaveBalance('us').cl?.earned).toBe(Math.round(2 * month))
    expect(setLeavePolicy(ADMIN, 'daysPerMonth', 1.25)).toMatch(/steps of 0.5/)
    expect(setLeaveRate(ADMIN, 'us', 31)).toMatch(/steps of 0.5/)
    expect(setLeavePolicy(ADMIN, 'daysPerMonth', 1.5)).toBeNull()
  })

  it('refuses anyone who cannot change the policy and names the permission', () => {
    expect(setLeaveRate(STAFF, 'us', 2)).toMatch(/needs permission/)
    expect(setLeavePolicy(STAFF, 'daysPerMonth', 2)).toMatch(/needs permission/)
  })
})

describe('working from home', () => {
  const today = iso(toIst(now()))

  it('stores the choice on the first check-in and remembers it', () => {
    expect(checkIn(STAFF, 'us', null, 'no location', 'home')).toMatch(/Home/)
    expect(currentLedger().places.us?.[today]).toBe('home')
    expect(currentLedger().lastPlace.us).toBe('home')
  })

  it('lets the person switch the same day but nobody else', () => {
    checkIn(STAFF, 'us', null, 'no location', 'home')
    expect(setPlace(STAFF, 'us', 'office')).toBeNull()
    expect(currentLedger().places.us?.[today]).toBe('office')
    expect(setPlace(OTHER, 'us', 'home')).toMatch(/your own day/)
    expect(setPlace(OTHER, 'sm', 'home')).toBe('Check in first')
  })

  it('applies the place of an approved correction to that day', () => {
    expect(requestCorrection(STAFF, 'us', '07/31/2026', 'Worked from home', 'home')).toBeNull()
    const c = currentLedger().corrections.find((x) => x.who === 'us' && x.place === 'home')
    expect(decideCorrection({ id: 'sk', n: 'Ashok S', r: 'lead' }, c?.id ?? '', 'approved')).toBeNull()
    expect(currentLedger().places.us?.['2026-07-31']).toBe('home')
  })

  it('counts home days in a month', () => {
    expect(homeInMonth({ '2026-07-03': 'home', '2026-07-09': 'office', '2026-08-01': 'home' }, '2026-07')).toBe(1)
    expect(homeWorked({ id: 'us', doj: '' }, 'Jul 2026')).toBeLessThanOrEqual(homeInMonth(currentLedger().places.us, monthPrefix('Jul 2026')))
  })

  it('counts only days that were worked', () => {
    const us = { id: 'us', doj: '' }
    expect(requestCorrection(STAFF, 'us', '07/31/2026', 'Worked from home', 'home')).toBeNull()
    const c = currentLedger().corrections.find((x) => x.who === 'us' && x.place === 'home')
    expect(decideCorrection({ id: 'sk', n: 'Ashok S', r: 'lead' }, c?.id ?? '', 'approved')).toBeNull()
    const base = homeWorked(us, 'Jul 2026')
    const leave = [{ id: 'L1', who: 'us', st: 'approved', type: 'pl', from: new Date(2026, 6, 31), to: new Date(2026, 6, 31), days: 1 }] as Leave[]
    expect(homeWorked(us, 'Jul 2026', leave)).toBe(base - 1)
    expect(homeWorked({ id: 'us', doj: '08/01/2026' }, 'Jul 2026')).toBe(0)
  })

  it('refuses a place for a day with no check-in', () => {
    expect(requestCorrection(STAFF, 'us', '07/29/2026', 'Worked from home', 'home')).toMatch(/no check-in on/)
    expect(requestCorrection(STAFF, 'us', '07/29/2026', 'Worked from home')).toBeNull()
  })

  it('counts a server home day only when it has punches', () => {
    const day = (over: Partial<WireDay>): WireDay => ({
      staff_member_id: 'a', work_on: '2026-10-12', status: 'present', shift_id: null, shift_name: null, first_in: null, last_out: null,
      worked_minutes: 0, late_minutes: 0, overtime_minutes: 0, missing: null, flagged: false, holiday: false, location: null, ...over,
    })
    const t = monthTotals([day({ location: 'home' }), day({ location: 'home', status: 'in_progress' }), day({ location: 'office' }), day({ status: 'absent', location: null })]).get('a')
    expect(t).toMatchObject({ present: 3, home: 2 })
  })
})
