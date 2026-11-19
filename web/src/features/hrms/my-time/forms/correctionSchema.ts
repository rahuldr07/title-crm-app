import { z } from 'zod/mini'
import { filled } from '@/shared/lib/forms'
import { currentDateFormat, isDate, parseDate } from '@/shared/lib/format'

export const correctionSchema = z.object({
  day: z.string().check(z.refine((v) => isDate(parseDate(v)), { error: () => `Write the day as ${currentDateFormat()}.` })),
  ask: filled('Say what really happened that day.'),
  place: z.string(),
})
