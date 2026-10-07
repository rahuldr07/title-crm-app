import { z } from 'zod/mini'
import { numberFrom } from '@/shared/lib/forms'
import type { SlaRule } from '@/domain/assignment/sla'

export const slaSchema = (sla: readonly SlaRule[], max = 336) => {
  const HOURS = `A turnaround between 1 and ${max} hours.`
  return z
    .object({
      cl: z.string(),
      pr: z.string(),
      h: numberFrom((v) => parseInt(v, 10)).check(z.gte(1, HOURS), z.lte(max, HOURS)),
    })
    .check(
      z.superRefine(({ cl, pr }, ctx) => {
        if (sla.some((x) => x.cl === cl && x.pr === pr))
          ctx.addIssue({
            code: 'custom',
            path: ['pr'],
            input: pr,
            message: `${cl} · ${pr} already has a rule. Edit its hours in the table instead of adding a second one — two rules for the same pair is how a due date becomes unpredictable.`,
          })
      }),
    )
}
