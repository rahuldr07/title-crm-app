import { z } from 'zod/mini'
import { filled } from '@/shared/lib/forms'

export const newLevelSchema = z.object({
  name: filled('Name the level, for example “Senior searchers, PA and NJ”.'),
})
