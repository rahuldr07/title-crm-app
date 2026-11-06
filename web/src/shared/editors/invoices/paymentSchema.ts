import { z } from 'zod/mini'
import { numberFrom } from '@/shared/lib/forms'
import { currentDateFormat, isDate, parseDate } from '@/shared/lib/format'

export const paymentSchema = z.object({
  amount: numberFrom(parseFloat),
  on: z.pipe(
    z.string().check(z.refine((v) => isDate(parseDate(v)), { error: () => `Write the day it arrived as ${currentDateFormat()}.` })),
    z.transform(parseDate),
  ),
  ref: z.string().check(z.trim(), z.maxLength(60, 'Keep the reference under 60 characters.')),
})
