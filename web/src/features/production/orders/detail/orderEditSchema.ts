import { z } from 'zod/mini'
import { filled } from '@/shared/lib/forms'

export const orderEditSchema = z.object({
  file: z.string(),
  street: filled('A street address is required.'),
  city: filled('A city is required.'),
  state: z.string().check(z.regex(/^[A-Z]{2}$/, 'Two capital letters, like PA.')),
  zip: z.string().check(z.regex(/^$|^[0-9]{5}(-[0-9]{4})?$/, 'Five digits, or five plus four.')),
  parcel: z.string(),
  effective: z.string().check(z.regex(/^$|^\d{4}-\d{2}-\d{2}$/, 'Pick a date.')),
  instructions: z.string(),
  buyers: z.string(),
  sellers: z.string(),
})

export type OrderEditValues = z.infer<typeof orderEditSchema>
