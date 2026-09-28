import { z } from 'zod/mini'
import { numberFrom } from '@/shared/lib/forms'
import { openingProblems } from '@/features/hrms/recruitment/hiring'

export const openingSchema = z
  .object({
    title: z.string(),
    dep: z.string(),
    seats: numberFrom(Number),
    type: z.string(),
    why: z.string(),
  })
  .check(
    z.superRefine(({ title, seats, why }, ctx) => {
      for (const p of openingProblems({ title, n: seats, why })) ctx.issues.push({ code: 'custom', path: [p.field], input: p.field, message: p.message })
    }),
  )
