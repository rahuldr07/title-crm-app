import { z } from 'zod/mini'
import { freshName } from '@/shared/lib/forms'

export const roleSchema = (taken: (name: string) => boolean) =>
  z.object({
    n: freshName('A name is required.', taken, (n) => `There is already a role called ${n}.`),
    desc: z.string().check(z.trim()),
    p: z.array(z.string()).check(z.minLength(1, 'A role that can do nothing is not much use — pick at least one permission.')),
  })
