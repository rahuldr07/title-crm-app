import { z } from 'zod/mini'

export const signInSchema = z.object({
  email: z.string().check(z.refine((v) => !!v.trim(), 'Enter your work email.')),
  password: z.string().check(z.minLength(1, 'Enter your password.')),
  remember: z.boolean(),
})
