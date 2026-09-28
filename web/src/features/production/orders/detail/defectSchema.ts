import { z } from 'zod/mini'
import { filled } from '@/shared/lib/forms'

export const defectSchema = z.object({
  criterion: z.string(),
  note: filled('Say what was wrong. That sentence is the whole value of the record.'),
})
