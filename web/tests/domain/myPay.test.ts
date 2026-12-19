import { describe, expect, it } from 'vitest'
import { PAYMONTHS } from '@/data/hrms'
import { payslipOf } from '@/domain/payroll/payroll'
import { PAY_WORDS } from '@/domain/payroll/payWords'
import { personById } from '@/domain/people/roster'
import { payFigures } from '@/features/hrms/my-pay/myPay'

describe('My pay’s latest payslip', () => {
  it('adds up to what was paid to the account when a claim is repaid', () => {
    const uma = personById('us')!
    const month = PAYMONTHS.find((m) => payslipOf(uma, m).claims > 0)
    expect(month).toBeDefined()
    const s = payslipOf(uma, month!)
    const f = payFigures({ gross: s.gross, taken: s.totalDed, claims: s.claims, net: s.net })
    const of = (label: string) => f.parts.find(([l]) => l === label)?.[1] ?? 0
    expect(of(PAY_WORDS.claims)).toBe(s.claims)
    expect(of('Gross earnings') - of('Deductions') + of(PAY_WORDS.claims)).toBe(f.paid)
    expect(f.paid).toBe(s.net)
  })

  it('leaves the claims figure out when nothing was claimed', () => {
    expect(payFigures({ gross: 100, taken: 20, claims: 0, net: 80 }).parts.map(([l]) => l)).toEqual(['Gross earnings', 'Deductions'])
  })
})
