import { describe, expect, it } from 'vitest'
import { unpaidPayslip } from '@/domain/approvals/serverRows'
import { seedRows } from '@/domain/approvals/seedRows'
import { currentLedger } from '@/domain/attendance/timeclock'
import { can } from '@/domain/auth/permissions'
import { currentLeave, fileLeave } from '@/domain/leave/leaveStore'
import { currentLoans } from '@/domain/loans/loanStore'
import { currentClaims } from '@/domain/payroll/claims'
import { currentOvertime } from '@/domain/payroll/overtime'
import { personById } from '@/domain/people/roster'
import { must } from './must'

const rowsFor = (id: string) => {
  const me = must(personById(id), id)
  const { corrections, swaps } = currentLedger()
  return seedRows(me, (k) => can(me, k), { leave: currentLeave(), corrections, swaps, overtime: currentOvertime(), loans: currentLoans(), claims: currentClaims() })
}
const kinds = (id: string) => [...new Set(rowsFor(id).waiting.map((r) => r.kind))]

describe('the Approvals inbox', () => {
  it('holds every kind an admin decides, in one order', () => {
    expect(kinds('hw')).toEqual(['leave', 'correction', 'overtime', 'swap', 'loan', 'claim'])
  })

  it('shows a lead the leave and time they decide, and no money that is not theirs', () => {
    expect(kinds('sk')).toEqual(['leave', 'correction', 'overtime', 'swap'])
    expect(JSON.stringify(rowsFor('sk').waiting.map(({ fact, facts, flags }) => [fact, facts, flags]))).not.toMatch(/₹/)
  })

  it('keeps a person’s own request out of what they decide, naming who decides it', () => {
    const { waiting, mine } = rowsFor('sk')
    expect(waiting.some((r) => r.whoId === 'sk')).toBe(false)
    expect(mine.map((r) => [r.kind, r.who, r.decider])).toEqual([['overtime', 'Ashok S', 'Harry Whitfield']])
  })

  it('is empty for staff, who decide nothing', () => {
    expect(rowsFor('us')).toEqual({ waiting: [], mine: [] })
  })

  it('names the unpaid days of a leave and the payslip they land on', () => {
    expect(fileLeave({ id: 'us', r: 'staff' }, { who: 'us', type: 'lop', from: new Date(2026, 7, 10), to: new Date(2026, 7, 11), days: 2, reason: 'Family' })).toBeNull()
    const row = must(rowsFor('sk').waiting.find((r) => r.whoId === 'us' && r.kind === 'leave'), 'the leave just filed')
    expect(row.facts).toContainEqual(['Unpaid', '2 days unpaid, on the Aug 2026 payslip'])
    expect(row.flags).toContain('2 days unpaid')
    expect(row.clean).toBe(false)
  })

  it('names both payslips when unpaid leave crosses a month', () => {
    expect(unpaidPayslip('2026-07-28', '2026-07-30')).toBe('the Jul 2026 payslip')
    expect(unpaidPayslip('2026-07-28', '2026-08-04')).toBe('the Jul 2026 or Aug 2026 payslip')
  })

  it('names the payslip a loan’s first instalment comes off', () => {
    const row = must(rowsFor('hw').waiting.find((r) => r.kind === 'loan'), 'a requested loan')
    expect(row.facts).toContainEqual(['Recovery', expect.stringMatching(/ a month, from the Sep 2026 payslip$/)])
  })

  it('decides through the request’s own write, and the row leaves the inbox', async () => {
    const row = must(rowsFor('sk').waiting.find((r) => r.who === 'Pavan Kumar' && r.kind === 'leave'), 'Pavan’s leave')
    expect(await row.decide('approved')).toBeNull()
    expect(rowsFor('sk').waiting.some((r) => r.id === row.id)).toBe(false)
  })
})
