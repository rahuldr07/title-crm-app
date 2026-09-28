import { z } from 'zod/mini'
import { filled } from '@/shared/lib/forms'

export const addCountySchema = z.object({
  name: filled('A county name is required.'),
})
