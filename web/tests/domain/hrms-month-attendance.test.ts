import { describe, expect, it } from 'vitest'
import { ATT, PAYMONTHS } from '@/data/hrms'
import { liveRow, leaveDays, monthSoFar } from '@/domain/attendance/month'
import { currentLedger, decideCorrection } from '@/domain/attendance/timeclock'
import { currentLeave, decideLeave, fileLeave, type LeaveRequest } from '@/domain/leave/leaveStore'
import { attendanceOf, payMonthNote, setRunState } from '@/domain/payroll/payruns'
import { payTotals, payslipOf } from '@/domain/payroll/payroll'
import { currentStaff, personById } from '@/domain/people/roster'
import { must } from './must'

const JUL = 'Jul 2026'
const JUN = 'Jun 2026'
const HARRY = { id: 'hw', r: 'admin', n: 'Harry Whitfield' }
const ASHOK = { id: 'sk', r: 'lead', n: 'Ashok S' }
const person = (id: string) => must(personById(id), id)
const uma = () => person('us')

const approve = (who: string, request: Omit<LeaveRequest, 'who' | 'reason'>) => {
  expect(fileLeave({ id: who, r: 'staff' }, { who, reason: 'Family', ...request })).toBeNull()
  expect(decideLeave(ASHOK, must(currentLeave()[0], 'the request just filed').id, 'approved')).toBeNull()
}

describe('the month so far on a person’s page', () => {
  const JUL_10 = new Date(2026, 6, 10, 12)

  it('counts the working days to date, not the whole month, and none before they joined', () => {
    expect(monthSoFar(uma(), JUL_10)).toEqual({ present: 9, working: 9, lop: 0 })
    expect(monthSoFar({ id: 'new', doj: '07/08/2026' }, JUL_10)).toEqual({ present: 3, working: 3, lop: 0 })
  })

  it('takes approved leave off the days present, counting only unpaid days as loss of pay, and only up to the day', () => {
    approve('us', { type: 'lop', from: new Date(2026, 6, 6), to: new Date(2026, 6, 7), days: 2 })
    approve('us', { type: 'pl', from: new Date(2026, 6, 9), to: new Date(2026, 6, 9), days: 1 })
    approve('us', { type: 'lop', from: new Date(2026, 6, 20), to: new Date(2026, 6, 20), days: 1 })
    expect(monthSoFar(uma(), JUL_10)).toEqual({ present: 6, working: 9, lop: 2 })
  })
})

describe('the open month’s attendance', () => {
  it('takes in approved unpaid leave, so By month, the payslip and the run all see it', () => {
    const before = payslipOf(uma(), JUL)
    expect(attendanceOf(JUL, uma())).toMatchObject({ lop: 0, present: 27 })

    approve('us', { type: 'lop', from: new Date(2026, 6, 27), to: new Date(2026, 6, 29), days: 3 })

    expect(attendanceOf(JUL, uma())).toMatchObject({ lop: 3, paidLeave: 0, present: 24 })
    const after = payslipOf(uma(), JUL)
    expect(after.unpaid).toBe(3)
    expect(after.lopAmt).toBeGreaterThan(0)
    expect(after.net).toBeLessThan(before.net)
    expect(payTotals(JUL).lop.map((x) => x.p.id)).toContain('us')
  })

  it('counts paid leave against the balance and the excess as unpaid, on the last days', () => {
    approve('us', { type: 'cl', from: new Date(2026, 6, 22), to: new Date(2026, 6, 24), days: 3, overBalance: 1 })
    expect(attendanceOf(JUL, uma())).toMatchObject({ paidLeave: 2, lop: 1, present: 24 })
  })

  it('leaves a pending or declined request out', () => {
    expect(fileLeave({ id: 'us', r: 'staff' }, { who: 'us', type: 'lop', from: new Date(2026, 6, 27), to: new Date(2026, 6, 27), days: 1, reason: 'x' })).toBeNull()
    expect(attendanceOf(JUL, uma())?.lop).toBe(0)
    expect(decideLeave(ASHOK, must(currentLeave()[0], 'the request').id, 'rejected')).toBeNull()
    expect(attendanceOf(JUL, uma())?.lop).toBe(0)
  })

  it('treats a Sunday inside a request as a rest day, not a day of leave', () => {
    expect(leaveDays({ type: 'pl', from: new Date(2026, 6, 25), to: new Date(2026, 6, 27) }).map((d) => d.d.getDate())).toEqual([25, 27])
  })

  it('counts a recorded absence as unpaid until a correction for that day is approved', () => {
    expect(attendanceOf(JUL, person('jr'))?.lop).toBe(1)
    const c = must(currentLedger().corrections.find((x) => x.who === 'jr' && x.st === 'pending'), 'JP’s correction')
    expect(decideCorrection(ASHOK, c.id, 'approved')).toBeNull()
    expect(attendanceOf(JUL, person('jr'))).toMatchObject({ lop: 0, present: 26 })
    expect(payslipOf(person('jr'), JUL).unpaid).toBe(0)
  })

  it('does not double-count an absence that approved leave now covers', () => {
    approve('kv', { type: 'sl', from: new Date(2026, 6, 14), to: new Date(2026, 6, 14), days: 1 })
    expect(attendanceOf(JUL, person('kv'))).toMatchObject({ lop: 0, paidLeave: 1 })
  })
})

describe('a month payroll has locked or closed', () => {
  it('freezes at the lock, so a later decision does not move the payslip', () => {
    expect(setRunState(HARRY, JUL, 'locked')).toBeNull()
    const locked = payslipOf(uma(), JUL).net
    approve('us', { type: 'lop', from: new Date(2026, 6, 27), to: new Date(2026, 6, 29), days: 3 })
    expect(attendanceOf(JUL, uma())?.lop).toBe(0)
    expect(payslipOf(uma(), JUL).net).toBe(locked)
    expect(setRunState(HARRY, JUL, 'approved')).toBeNull()
    expect(attendanceOf(JUL, uma())?.lop).toBe(0)
  })

  it('keeps what an approved month was approved with', () => {
    const kept = ATT[JUN]?.us
    approve('us', { type: 'lop', from: new Date(2026, 5, 22), to: new Date(2026, 5, 23), days: 2 })
    expect(attendanceOf(JUN, uma())).toEqual(kept)
  })
})

describe('the seed’s July', () => {
  it('agrees with its own leave register and absences, person by person', () => {
    for (const p of currentStaff()) expect(ATT[JUL]?.[p.id], p.n).toEqual(liveRow(p, JUL))
  })

  it('gives Prasad the five days of July leave the register holds', () => {
    const july = currentLeave().filter((l) => l.who === 'pd' && l.st === 'approved' && l.from.getMonth() === 6)
    expect(july.reduce((a, l) => a + l.days, 0)).toBe(5)
    expect(attendanceOf(JUL, person('pd'))?.paidLeave).toBe(5)
  })

  it('is the open month', () => {
    expect(PAYMONTHS.at(-1)).toBe(JUL)
  })
})

describe('a payslip with unpaid days', () => {
  it('lists earnings that add up to the gross, with the reduction equal to the full month less what is paid', () => {
    const s = payslipOf(person('kv'), JUL)
    expect(s.unpaid).toBe(1)
    const salary = s.earn.slice(0, 4).reduce((a, [, v]) => a + v, 0)
    expect(s.st.gross - salary).toBe(s.lopAmt)
    expect(s.earn.reduce((a, [, v]) => a + v, 0)).toBe(s.gross)
  })
})

describe('where a leave’s unpaid days are paid', () => {
  it('says when the month is already approved, or has no pay run yet', () => {
    expect(payMonthNote(new Date(2026, 5, 16))).toBe('Jun 2026 pay is already approved, so no payslip takes these days')
    expect(payMonthNote(new Date(2026, 6, 20))).toBeNull()
    expect(payMonthNote(new Date(2026, 7, 11))).toBe('Aug 2026 has no pay run yet, so no payslip shows these days yet')
  })
})
