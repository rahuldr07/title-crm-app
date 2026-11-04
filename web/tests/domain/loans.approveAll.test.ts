import { describe, expect, it } from 'vitest'
import { approveLoans, currentLoans, requestLoan } from '@/domain/loans/loanStore'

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
