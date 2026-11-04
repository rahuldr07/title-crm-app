import { describe, expect, it } from 'vitest'
import { nextPayrollMonth, scheduleFor } from '@/domain/loans/loans'
import { runClosed } from '@/domain/payroll/payruns'
import { LOANPAYMENTS, LOANS } from '@/data/loans'
import { must } from './must'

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
