import { z } from 'zod/mini'
import { freshName, yes } from '@/shared/lib/forms'

export const deptSchema = (taken: (name: string) => boolean) =>
  z.object({
    n: freshName('A name is required.', taken, (n) => `There is already a department called ${n}.`),
    desc: z.string().check(z.trim()),
    auto: yes,
    pair: z.string(),
  })
