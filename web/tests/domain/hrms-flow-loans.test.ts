import { describe, expect, it } from 'vitest'
import { loanDeductionsFor, scheduleFor } from '@/domain/loans/loans'
import type { LoanRecord } from '@/data/types'

const loan: LoanRecord = { id: 'Lk', who: 'kv', kind: 'loan', amt: 30000, emi: 5000, paid: 10000, st: 'active', reqAt: new Date(2026, 7, 3), takenOn: new Date(2026, 7, 3), note: '' }
const cash = [{ id: 'p1', loanId: 'Lk', mn: 'manual', amt: 10000, at: new Date(2026, 7, 3) }]

describe('a repayment made outside payroll', () => {
  it('shortens the schedule without moving the next payroll instalment', () => {
    const rows = scheduleFor(loan, cash)
    expect(rows.map((r) => [r.due, r.amount, r.status])).toEqual([
      ['Sep 2026', 5000, 'due'],
      ['Oct 2026', 5000, 'upcoming'],
      ['Nov 2026', 5000, 'upcoming'],
      ['Dec 2026', 5000, 'upcoming'],
    ])
    expect(loanDeductionsFor('kv', 'Sep 2026', [loan], cash).map((d) => d.amount)).toEqual([5000])
  })

  it('ends the schedule with what is left when that is less than an instalment', () => {
    const rows = scheduleFor({ ...loan, paid: 12000 }, [{ ...cash[0]!, amt: 12000 }])
    expect(rows.map((r) => r.amount)).toEqual([5000, 5000, 5000, 3000])
  })
})
