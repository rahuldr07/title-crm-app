import { z } from 'zod/mini'
import { freshName } from '@/shared/lib/forms'

export const permSchema = (taken: (wording: string) => boolean) =>
  z.object({
    n: freshName('Some wording is required.', taken, (w) => `There is already a permission worded “${w}”.`),
  })
