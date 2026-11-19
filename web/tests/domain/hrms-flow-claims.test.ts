import { describe, expect, it } from 'vitest'
import { claimMonth, currentClaims, decideClaim, fileClaim } from '@/domain/payroll/claims'
import { payslipOf } from '@/domain/payroll/payroll'
import { setRunState } from '@/domain/payroll/payruns'
import { personById } from '@/domain/people/roster'
import type { Actor } from '@/domain/auth/permissions'
import { must } from './must'

const DEV: Actor = { id: 'dn', r: 'staff' }
const HARRY = { id: 'hw', r: 'admin', n: 'Harry Whitfield' }
const dev = () => must(personById('dn'), 'Devendra')

describe('a reimbursement claim', () => {
  it('goes on the open run once approved, untaxed and on top of net pay', () => {
    expect(claimMonth()).toBe('Jul 2026')
    const before = payslipOf(dev(), 'Jul 2026')
    const filed = fileClaim(DEV, 'dn', { what: ' Courier to client — NTC ', amt: 420 })
    expect(filed.refused).toBeNull()
    expect(payslipOf(dev(), 'Jul 2026').net).toBe(before.net)
    expect(decideClaim(HARRY, filed.id ?? '', 'approved')).toBeNull()
    const after = payslipOf(dev(), 'Jul 2026')
    expect(after.net - before.net).toBe(420)
    expect(after.reimb).toContainEqual(['Courier to client — NTC', 420])
    expect(after.tds).toBe(before.tds)
  })

  it('pays the claims with the salary once: net pay is what the salary leaves, and what is paid adds the claims', () => {
    expect(decideClaim(HARRY, 'X3', 'approved')).toBeNull()
    const slip = payslipOf(dev(), 'Jul 2026')
    expect(slip.claims).toBe(slip.reimb.reduce((sum, [, amt]) => sum + amt, 0))
    expect(slip.claims).toBeGreaterThan(0)
    expect(slip.net - slip.claims).toBe(slip.gross - slip.totalDed)
  })

  it('counts the seed’s pending claim only once it is approved', () => {
    const before = payslipOf(dev(), 'Jul 2026').net
    expect(decideClaim(HARRY, 'X3', 'approved')).toBeNull()
    expect(payslipOf(dev(), 'Jul 2026').net - before).toBe(680)
  })

  it('refuses your own, another person’s, nothing claimed, and a month already approved', () => {
    expect(fileClaim(DEV, 'sm', { what: 'x', amt: 10 }).refused).toBe('A claim is filed by the person who spent the money.')
    expect(fileClaim(DEV, 'dn', { what: ' ', amt: 10 }).refused).toBe('Say what the money was spent on.')
    expect(fileClaim(DEV, 'dn', { what: 'Fees', amt: 0 }).refused).toBe('An amount in rupees above zero.')
    expect(decideClaim({ id: 'dn', r: 'staff' }, 'X3', 'approved')).toBe('That request is yours, so someone else has to decide it.')
    expect(decideClaim({ id: 'sm', r: 'staff' }, 'X3', 'approved')).toMatch(/needs permission/)
    expect(setRunState(HARRY, 'Jul 2026', 'locked')).toBeNull()
    expect(setRunState(HARRY, 'Jul 2026', 'approved')).toBeNull()
    expect(decideClaim(HARRY, 'X3', 'approved')).toBe('Jul 2026 payroll is approved, so its claims are settled. Ask for it to be filed again for the next month.')
    expect(claimMonth()).toBe('Aug 2026')
    expect(must(currentClaims().find((c) => c.id === 'X3'), 'X3').st).toBe('pending')
  })
})
