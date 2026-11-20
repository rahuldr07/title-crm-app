import { z } from 'zod/mini'
import { filled } from '@/shared/lib/forms'

export const swapSchema = z.object({
  date: filled('Which day is being swapped.'),
  to: filled('Choose who takes your shift.'),
  why: filled('A reason — it is what the approver is deciding on.'),
})
