import { z } from 'zod/mini'
import { freshName } from '@/shared/lib/forms'

export const areaRoleSchema = (taken: (name: string) => boolean) =>
  z.object({
    n: freshName('A name is required.', taken, (n) => `There is already a role called ${n}.`),
    desc: z.string().check(z.trim()),
  })
