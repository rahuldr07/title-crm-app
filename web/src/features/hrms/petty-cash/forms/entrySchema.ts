import { z } from 'zod/mini'
import { filled, numberFrom } from '@/shared/lib/forms'

const WHAT = 'An amount and what it was for.'

export const entrySchema = (balance: number) =>
  z
    .object({
      kind: z.enum(['debit', 'credit']),
      amount: numberFrom(Number).check(z.gt(0, WHAT)),
      what: filled(WHAT),
      by: z.string(),
      ref: z.string().check(z.trim()),
    })
    .check(
      z.superRefine(({ kind, amount, ref }, ctx) => {
        if (kind !== 'debit') return
        if (balance - amount < 0)
          ctx.issues.push({ code: 'custom', path: ['amount'], input: amount, message: 'The box does not hold that much. Record the top-up first.' })
        if (!ref)
          ctx.issues.push({
            code: 'custom',
            path: ['ref'],
            input: ref,
            message:
              'A receipt or voucher number. Cash out with nothing to show for it is the entry nobody can explain three months later. If there genuinely is no receipt, write “none” and it will be flagged rather than hidden.',
          })
      }),
    )
