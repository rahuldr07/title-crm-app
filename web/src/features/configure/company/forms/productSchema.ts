import { z } from 'zod/mini'
import { filled } from '@/shared/lib/forms'

export const productSchema = (taken: (code: string) => boolean) =>
  z.object({
    code: z.string().check(
      z.trim(),
      z.toUpperCase(),
      z.regex(/^[A-Z0-9_]{2,16}$/, 'The code is 2–16 capital letters, numbers or underscores.'),
      z.refine((v) => !taken(v), { error: (issue) => `${String(issue.input)} is already a product.` }),
    ),
    name: filled('A product needs a name.').check(z.maxLength(120, 'Keep the name under 120 characters.')),
  })
