import { z } from 'zod/mini'
import { freshName } from '@/shared/lib/forms'

export const statusSchema = (taken: (name: string) => boolean) =>
  z.object({
    name: freshName(
      'A status needs a name.',
      taken,
      (n) => `${n} already exists. Two statuses with the same name is how an order ends up in neither.`,
    ),
    colour: z.string(),
    pauses: z.boolean(),
    reason: z.boolean(),
  })
