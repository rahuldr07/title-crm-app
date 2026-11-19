import { describe, expect, it } from 'vitest'
import { saveRole } from '@/domain/auth/roles'
import { setRow } from '@/domain/auth/grants'
import { can, type Actor } from '@/domain/auth/permissions'
import { decideCorrection, requestCorrection, currentLedger, setWaived } from '@/domain/attendance/timeclock'
import { decideLeave, fileLeave, currentLeave } from '@/domain/leave/leaveStore'
import { now } from '@/shared/lib/clock'
import { claimOvertime, currentOvertime, decideOvertime } from '@/domain/payroll/overtime'
import { must } from './must'

const OWNER: Actor = { id: 'hw', r: 'admin' }
const UMA: Actor = { id: 'us', r: 'staff' }

const approverRole = () => {
  const g = setRow(setRow({}, 'leave', 'work', 'company'), 'attendance', 'work', 'company')
  return must(saveRole(OWNER, { n: 'HR approver', desc: 'Decides leave and attendance', p: [], g }).id, 'the role')
}

const pendingLeave = () => {
  expect(fileLeave(UMA, { who: 'us', type: 'CL', from: now(), to: now(), days: 1, reason: 'Family' })).toBeNull()
  return must(currentLeave().find((l) => l.who === 'us' && l.st === 'pending'), 'the request').id
}

describe('an HR approver role with leave and attendance but no orders', () => {
  it('decides leave and attendance, though it holds none of the old capabilities', () => {
    const hr = { id: 'sm', n: 'Sana M', r: approverRole() }
    expect(can(hr, 'all') || can(hr, 'assign')).toBe(false)
    expect(can(hr, 'leave.view') && can(hr, 'attendance.view')).toBe(true)
    expect(decideLeave(hr, pendingLeave(), 'approved')).toBeNull()
    expect(requestCorrection(UMA, 'us', '07/31/2026', 'At the registrar')).toBeNull()
    const c = must(currentLedger().corrections.find((x) => x.who === 'us' && x.st === 'pending'), 'the correction')
    expect(decideCorrection(hr, c.id, 'approved')).toBeNull()
    expect(claimOvertime(UMA, 'us', '07/31/2026', 60, 'Late file')).toBeNull()
    expect(decideOvertime(hr, must(currentOvertime()[0], 'the claim').id, 'approved')).toBeNull()
  })

  it('keeps the seed roles where they were: staff decide nothing, a lead and the owner decide both', () => {
    const staff = { id: 'sm', n: 'Sana M', r: 'staff' }
    expect(decideLeave(staff, pendingLeave(), 'approved')).toMatch(/Deciding a leave request/)
    expect(setWaived(staff, 'x', true)).toMatch(/Waiving a late mark/)
    expect(['leave.view', 'leave.approve', 'attendance.view', 'attendance.approve'].some((k) => can(staff, k))).toBe(false)
    for (const r of ['lead', 'admin']) {
      expect(['leave.view', 'leave.approve', 'attendance.view', 'attendance.approve'].every((k) => can({ id: 'sk', r }, k))).toBe(true)
    }
  })
})

describe('claiming overtime', () => {
  it('refuses a day that has not been worked yet', () => {
    const ahead = new Date(now().getTime() + 3 * 86_400_000)
    const d = `${String(ahead.getMonth() + 1).padStart(2, '0')}/${String(ahead.getDate()).padStart(2, '0')}/${ahead.getFullYear()}`
    expect(claimOvertime(UMA, 'us', d, 60, 'Ahead')).toBe('Overtime is claimed for a day already worked, not one ahead.')
  })

  it('refuses more than eight hours in one claim', () => {
    expect(claimOvertime(UMA, 'us', '07/31/2026', 481, 'Long day')).toBe('At most eight hours in one claim.')
  })
})
