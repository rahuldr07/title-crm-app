import { z } from 'zod/mini'
import { filled, isDuplicateName } from '@/shared/lib/forms'
import type { County } from '@/data/types'

export const countySchema = (counties: readonly County[], county: County | null) =>
  z
    .object({
      n: filled('A county name is required.'),
      st: z.string().check(z.trim(), z.toUpperCase(), z.regex(/^[A-Z]{2}$/, 'Use a two-letter state code.')),
      idx: z.string(),
      urls: z.array(z.string().check(z.trim())),
    })
    .check(
      z.superRefine(({ n, st }, ctx) => {
        const inState = counties.filter((c) => c.st === st)
        const isEdited = (c: County) => !!county && c.n === county.n && c.st === county.st
        if (isDuplicateName(inState, n, (c) => c.n, isEdited))
          ctx.addIssue({ code: 'custom', path: ['n'], input: n, message: `${n}, ${st} is already on file.` })
      }),
    )
