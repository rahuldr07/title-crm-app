import { z } from 'zod/mini'
import type { Lead } from '@/data/types'
import { filled, numberFrom } from '@/shared/lib/forms'

export const leadSchema = z.object({
  co: filled('A company name is required.'),
  loc: z.string().check(z.trim()),
  st: z.custom<Lead['st']>(),
  own: z.string(),
  deal: numberFrom(parseFloat),
  lost: z.string().check(z.trim()),
})

export const noteSchema = z.object({ t: z.string().check(z.trim()) })

export const contactSchema = z
  .object({
    n: z.string(),
    role: z.string(),
    e: z.string(),
    p: z.string(),
    main: z.boolean(),
  })
  .check(z.refine((d) => !!(d.n.trim() || d.e.trim()), { path: ['n'], error: 'Give a name or an email, at least one of the two.' }))
