import { describe, expect, it } from 'vitest'
import { paidStaff, payslipOf, payTotals } from '@/domain/payroll/payroll'
import { payParts } from '@/domain/payroll/payWords'
import { LATEST_PAY_MONTH } from '@/domain/payroll/payruns'
import { must } from './must'

const month = LATEST_PAY_MONTH
const totals = payTotals(month)
const card = payParts(totals)
const register = totals.list.reduce((a, x) => a + payParts(x).paid, 0)
const settings = payParts(payTotals(LATEST_PAY_MONTH)).paid
const uma = must(paidStaff(month).find((p) => p.n.startsWith('Uma')), 'Uma on the run')
const umaRow = must(totals.list.find((x) => x.p.id === uma.id), 'Uma in the register')

describe('what is paid to account', () => {
  it('is the same figure on the Payroll card, the Register total and Pay settings', () => {
    expect(card.paid).toBe(register)
    expect(settings).toBe(card.paid)
  })

  it('is the same on a payslip and its register row', () => {
    expect(payParts(payslipOf(uma, month)).paid).toBe(payParts(umaRow).paid)
  })

  it('is salary after deductions plus claims, and claims are counted once', () => {
    for (const x of totals.list) {
      const parts = payParts(x)
      expect(parts.afterDed + parts.claims).toBe(parts.paid)
      expect(parts.afterDed).toBe(x.gross - x.totalDed)
    }
    expect(card.afterDed + card.claims).toBe(card.paid)
  })

  it('pins the seed run', () => {
    expect([card.afterDed, card.claims, card.paid]).toEqual([797030, 2240, 799270])
    expect([payParts(umaRow).afterDed, payParts(umaRow).paid]).toEqual([24242, 25482])
  })
})
