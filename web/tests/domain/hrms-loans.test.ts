import { describe, expect, it } from 'vitest'
import { currentLoans, recordRepayment } from '@/domain/loans/loanStore'
import { loanProgress } from '@/domain/loans/loans'
import type { Actor } from '@/domain/auth/permissions'
import { must } from './must'

const ADMIN: Actor = { id: 'hw', r: 'admin' }
const STAFF: Actor = { id: 'rm', r: 'staff' }
const loan = (id: string) => must(currentLoans().find((l) => l.id === id), id)

describe('a repayment made outside payroll', () => {
  it('is recorded against the loan and lowers what is left', () => {
    expect(recordRepayment(ADMIN, 'L1', 10000)).toBeNull()
    expect(loan('L1').paid).toBe(40000)
    expect(loan('L1').st).toBe('active')
  })

  it('closes the loan when it pays off the rest', () => {
    expect(recordRepayment(ADMIN, 'L1', 30000)).toBeNull()
    expect(loan('L1')).toMatchObject({ paid: 60000, st: 'closed' })
  })

  it('refuses more than is left, naming what is left', () => {
    expect(recordRepayment(ADMIN, 'L1', 30001)).toBe('Only ₹30,000 is left on this loan.')
  })

  it('refuses nothing, and a closed loan', () => {
    expect(recordRepayment(ADMIN, 'L1', 0)).toBe('An amount above zero.')
    recordRepayment(ADMIN, 'L1', 30000)
    expect(recordRepayment(ADMIN, 'L1', 100)).toBe('This loan is closed. Nothing is left to repay.')
  })

  it('needs the pricing capability', () => {
    expect(recordRepayment(STAFF, 'L1', 100)).toMatch(/needs permission/)
    expect(loan('L1').paid).toBe(30000)
  })
})

describe('how far a loan has been repaid', () => {
  it('gives the share repaid and the instalments left', () => {
    expect(loanProgress({ amt: 60000, paid: 30000, emi: 5000 })).toEqual({ pct: 50, left: 30000, instalments: 6 })
    expect(loanProgress({ amt: 100, paid: 100, emi: 0 })).toEqual({ pct: 100, left: 0, instalments: 0 })
  })
})
