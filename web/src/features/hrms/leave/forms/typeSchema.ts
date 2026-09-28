import { z } from 'zod/mini'
import { numberFrom } from '@/shared/lib/forms'

export const typeSchema = z.object({
  n: z.string(),
  annual: numberFrom(Number),
  carry: numberFrom(Number),
  d: z.string(),
  enc: z.boolean(),
})
