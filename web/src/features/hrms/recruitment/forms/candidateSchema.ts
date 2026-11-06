import { z } from 'zod/mini'
import { numberFrom } from '@/shared/lib/forms'
import { candidateProblems } from '@/features/hrms/recruitment/hiring'
import type { Opening } from '@/data/types'

export const candidateSchema = (openings: readonly Opening[]) =>
  z
    .object({
      n: z.string(),
      job: z.string(),
      exp: numberFrom(Number),
      src: z.string(),
      note: z.string(),
    })
    .check(
      z.superRefine((d, ctx) => {
        for (const p of candidateProblems(d, openings)) ctx.issues.push({ code: 'custom', path: [p.field], input: p.field, message: p.message })
      }),
    )
