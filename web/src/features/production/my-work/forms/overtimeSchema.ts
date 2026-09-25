import { z } from 'zod/mini'
import { filled, numberFrom } from '@/shared/lib/forms'

export const MIN_MINUTES = 15

export const overtimeSchema = z.object({
  date: z.string().check(z.trim()),
  minutes: numberFrom((v) => parseInt(v, 10)).check(z.gte(MIN_MINUTES, 'At least fifteen minutes.')),
  why: filled('A reason — what would not have been done otherwise.'),
})
