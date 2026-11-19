import { z } from 'zod/mini'

export const draftSchema = z.object({
  client: z.string(),
  file: z.string(),
  product: z.string(),
  tier: z.enum(['standard', 'priority', 'rush']),
  street: z.string(),
  city: z.string(),
  state: z.string().check(z.regex(/^$|^[A-Z]{2}$/, 'Two capital letters, like PA.')),
  zip: z.string().check(z.regex(/^$|^[0-9]{5}(-[0-9]{4})?$/, 'Five digits, or five plus four.')),
  county: z.string(),
})

export type DraftValues = z.infer<typeof draftSchema>
