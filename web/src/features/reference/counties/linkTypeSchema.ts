import { z } from 'zod/mini'
import { freshName, yes } from '@/shared/lib/forms'

export const linkTypeSchema = (taken: (name: string) => boolean) =>
  z.object({
    n: freshName('A name is required.', taken, (n) => `There is already a link type called ${n}.`),
    req: yes,
    note: z.string().check(z.trim()),
  })
