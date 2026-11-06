import { z } from 'zod/mini'
import { filled } from '@/shared/lib/forms'
import { currentDateFormat, isDate, parseDate } from '@/shared/lib/format'

export const invoiceSchema = (emptyDay: (client: string) => string | null) =>
  z
    .object({
      cl: filled('Choose the client to bill.'),
      issued: z.pipe(
        z.string().check(z.refine((v) => !v.trim() || isDate(parseDate(v)), { error: () => `Write the day as ${currentDateFormat()}.` })),
        z.transform(parseDate),
      ),
    })
    .check(
      z.refine((d) => isDate(d.issued), {
        path: ['issued'],
        error: (iss) => emptyDay(String((iss.input as { cl?: unknown }).cl ?? '')) ?? 'Give the day it is issued.',
      }),
    )
