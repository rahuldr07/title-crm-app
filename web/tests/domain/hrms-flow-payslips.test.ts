import { describe, expect, it } from 'vitest'
import { payslipOf, ytd } from '@/domain/payroll/payroll'
import { personById } from '@/domain/people/roster'
import { must } from './must'

describe('a year to date over the months a person was paid', () => {
  it('leaves out a month that is not in the list', () => {
    const uma = must(personById('us'), 'Uma')
    const all = ytd(uma, 'Jul 2026')
    const paid = ytd(uma, 'Jul 2026', ['Apr 2026', 'May 2026', 'Jul 2026'])
    expect(all.months).toBe(4)
    expect(paid.months).toBe(3)
    expect(all.net - paid.net).toBe(payslipOf(uma, 'Jun 2026').net)
  })
})
