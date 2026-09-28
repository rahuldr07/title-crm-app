import { z } from 'zod/mini'
import { filled } from '@/shared/lib/forms'
import { currentDateFormat, isDate, parseDate, usDate } from '@/shared/lib/format'

const day = z.pipe(
  z.string().check(
    z.trim(),
    z.refine((v) => !v || isDate(parseDate(v)), { error: () => `Write the day as ${currentDateFormat()}.` }),
  ),
  z.transform((v) => (v ? usDate(parseDate(v)) : '')),
)

export const newOrderSchema = z.object({
  addr: filled('A property address is required.'),
  county: filled('A county is required — it decides the recording conventions and which links the searcher gets.'),
  st: z.string(),
  parcel: z.string(),
  client: z.string().check(z.minLength(1, 'Choose a client.')),
  product: z.string(),
  ref: z.string(),
  eff: day,
  buyer: z.string(),
  seller: z.string(),
  instr: z.string(),
  tier: z.string(),
})
