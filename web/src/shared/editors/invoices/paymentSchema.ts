import { z } from 'zod/mini'
import { numberFrom } from '@/shared/lib/forms'

export const paymentSchema = z.object({
  amount: numberFrom(parseFloat),
})
