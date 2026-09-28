import { z } from 'zod/mini'
import type { Update } from '@/data/types'

const MIN_BODY = 12

export const updateSchema = z.object({
  kind: z.custom<Update['kind']>(),
  body: z
    .string()
    .check(
      z.trim(),
      z.minLength(
        MIN_BODY,
        'Write enough to be useful to someone who was not here. A few words is a note to yourself, not a handover.',
      ),
    ),
})
