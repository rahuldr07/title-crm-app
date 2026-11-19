import { z } from 'zod/mini'
import { filled, numberFrom } from '@/shared/lib/forms'
import type { PolicyResult } from '@/domain/loans/loans'
import type { LoanKind } from '@/data/types'

export const loanSchema = (policyOf: (kind: LoanKind, amount: number) => PolicyResult) =>
  z
    .object({
      kind: z.enum(['loan', 'advance']),
      amt: numberFrom(Number).check(z.gt(0, 'Enter an amount greater than zero.')),
      emi: numberFrom(Number).check(z.gt(0, 'Enter an amount per payslip above zero.')),
      note: filled('Say what it is for — the person deciding this will ask otherwise.'),
    })
    .check(
      z.superRefine(({ kind, amt, emi }, ctx) => {
        if (amt > 0 && emi > amt) ctx.issues.push({ code: 'custom', path: ['emi'], input: emi, message: 'The EMI cannot be more than the amount itself.' })
        const policy = amt > 0 ? policyOf(kind, amt) : null
        if (policy && !policy.ok) ctx.issues.push({ code: 'custom', path: ['amt'], input: amt, message: policy.reason })
      }),
    )
