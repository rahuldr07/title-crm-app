import { z } from 'zod/mini'
import { freshName, yes } from '@/shared/lib/forms'

export const serverDeptSchema = (taken: (name: string) => boolean) =>
  z.object({
    n: freshName('A name is required.', taken, (n) => `There is already a department called ${n}.`),
    desc: z.string().check(z.trim(), z.maxLength(300, 'At most 300 characters.')),
    auto: yes,
    pair: z.string(),
  })
