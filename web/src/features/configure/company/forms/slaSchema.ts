import { z } from 'zod/mini'
import { numberFrom } from '@/shared/lib/forms'
import type { SlaRule } from '@/domain/assignment/sla'

const HOURS = 'A turnaround between 1 and 336 hours.'

export const slaSchema = (sla: readonly SlaRule[]) =>
  z
    .object({
      cl: z.string(),
      pr: z.string(),
      h: numberFrom((v) => parseInt(v, 10)).check(z.gte(1, HOURS), z.lte(336, HOURS)),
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
