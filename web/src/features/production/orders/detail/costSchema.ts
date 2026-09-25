import { z } from 'zod/mini'
import { filled, numberFrom } from '@/shared/lib/forms'

export const costSchema = z.object({
  what: filled('A description — a cost line without one cannot be billed on.'),
  amount: numberFrom((v) => Math.round(parseFloat(v) * 100) / 100).check(
    z.gt(0, 'An amount above zero — a cost line without one cannot be billed on.'),
  ),
})
