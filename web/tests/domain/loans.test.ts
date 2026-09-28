import { describe, expect, it } from 'vitest'
import { scheduleFor } from '@/domain/loans/loans'
import { monthLabel } from '@/shared/lib/format'
import type { LoanRecord } from '@/data/types'
import { must } from './must'

const loan: LoanRecord = {
  id: 'Lx',
  who: 'pd',
  kind: 'loan',
  amt: 30000,
  emi: 10000,
  paid: 10000,
  st: 'active',
  reqAt: new Date(2025, 10, 18),
  takenOn: new Date(2025, 10, 20),
  note: '',
}

describe('a loan’s schedule', () => {
  it('dates each instalment, and prints the month from that date', () => {
    const rows = scheduleFor(loan, [{ id: 'p1', loanId: 'Lx', mn: 'Dec 2025', amt: 10000, at: new Date(2025, 11, 28) }])
    expect(rows.map((r) => r.on)).toEqual([new Date(2025, 11, 1), new Date(2026, 0, 1), new Date(2026, 1, 1)])
    expect(rows.map((r) => r.due)).toEqual(rows.map((r) => monthLabel(r.on)))
  })

  it('orders the next payment across a year end by its date, not its label', () => {
    const rows = scheduleFor(loan, [{ id: 'p1', loanId: 'Lx', mn: 'Dec 2025', amt: 10000, at: new Date(2025, 11, 28) }])
    const next = must(rows.find((r) => r.status === 'due'), 'a payment due')
    expect(next.due).toBe('Jan 2026')
    expect(+next.on).toBeGreaterThan(+must(rows[0], 'the first instalment').on)
  })
})
