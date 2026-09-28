import { z } from 'zod/mini'

export const closeSchema = (name: string) =>
  z.object({
    typed: z.string().check(z.refine((v) => v.trim() === name, 'The name does not match. This is deliberately awkward.')),
  })
