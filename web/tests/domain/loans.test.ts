import { describe, expect, it } from 'vitest'
import { scheduleFor, loanProgress, loanDeductionsFor, nextPayrollMonth } from '@/domain/loans/loans'
import { monthLabel } from '@/shared/lib/format'
import { must } from './must'
import { currentLoans, recordRepayment, approveLoans, requestLoan } from '@/domain/loans/loanStore'
import { runClosed } from '@/domain/payroll/payruns'
import { LOANPAYMENTS, LOANS } from '@/data/loans'
import type { LoanRecord } from '@/data/types'
import type { Actor } from '@/domain/auth/permissions'

describe('the schedule', () => {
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
})

describe('repayments', () => {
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
})

describe('repayments and the schedule', () => {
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
})

describe('the payroll a loan is recovered in', () => {
  describe('the next payroll a loan is recovered in', () => {
    const none = () => false
    const closedIn = (month: string, state: string) => (mn: string) => mn === month && runClosed(state as never)

    it('is the month the clock is in while that month’s run is open, because a month is paid at its end', () => {
      expect(nextPayrollMonth(none, new Date(2026, 7, 3))).toBe('Aug 2026')
      expect(nextPayrollMonth(closedIn('Dec 2026', 'draft'), new Date(2026, 11, 31))).toBe('Dec 2026')
    })

    it('is the month after once this month’s run is approved or paid, when its instalments were recovered', () => {
      for (const state of ['approved', 'paid']) expect(nextPayrollMonth(closedIn('Aug 2026', state), new Date(2026, 7, 3))).toBe('Sep 2026')
      expect(nextPayrollMonth(closedIn('Dec 2026', 'approved'), new Date(2026, 11, 31))).toBe('Jan 2027')
    })

    it('stays on this month while its run is only locked, as approving it still recovers', () =>
      expect(nextPayrollMonth(closedIn('Aug 2026', 'locked'), new Date(2026, 7, 3))).toBe('Aug 2026'))

    it('agrees with the Next column of every active loan on the seed day', () => {
      const preview = nextPayrollMonth(none, new Date(2026, 7, 3, 17, 30))
      for (const l of LOANS.filter((x) => x.st === 'active')) {
        const due = must(scheduleFor(l, LOANPAYMENTS).find((r) => r.status === 'due'), `${l.id} has a payment due`)
        expect(due.due).toBe(preview)
      }
    })
  })
})

describe('approving at once', () => {
  const HW = { id: 'hw', r: 'admin' }
  const st = (id: string) => currentLoans().find((l) => l.id === id)?.st

  describe('approving every waiting request at once', () => {
    it('approves the ones that may be approved and names the ones refused, with the reason', () => {
      const own = requestLoan(HW, { who: 'hw', kind: 'loan', amt: 9000, emi: 3000, note: 'Test' })
      if (!own.ok) throw new Error(own.why)
      const out = approveLoans(HW, ['L8', own.loan.id])
      expect(out.approved).toEqual(['L8'])
      expect(out.refused).toEqual([{ id: own.loan.id, reason: 'You cannot decide your own request' }])
      expect(st('L8')).toBe('active')
      expect(st(own.loan.id)).toBe('requested')
    })

    it('approves nothing when the person may not decide loans at all', () => {
      const out = approveLoans({ id: 'us', r: 'staff' }, ['L8'])
      expect(out.approved).toEqual([])
      expect(out.refused).toHaveLength(1)
      expect(st('L8')).toBe('requested')
    })
  })
})

describe('asking for money', () => {
  it('checks the policy where the request is written', () => {
    const HW = { id: 'hw', r: 'admin' }
    const big = requestLoan(HW, { who: 'hw', kind: 'advance', amt: 10_000_000, emi: 1000, note: 'Test' })
    expect(big).toEqual({ ok: false, why: 'Advances are capped at 50% of monthly net pay' })
    const first = requestLoan(HW, { who: 'hw', kind: 'advance', amt: 1000, emi: 1000, note: 'Test' })
    expect(first.ok).toBe(true)
    const second = requestLoan(HW, { who: 'hw', kind: 'advance', amt: 1000, emi: 1000, note: 'Test' })
    expect(second.ok).toBe(false)
  })
})
