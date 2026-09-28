import { z } from 'zod/mini'

export const approveSchema = (expected: string) =>
  z.object({
    name: z
      .string()
      .check(z.trim(), z.refine((v) => v === expected, `Type ${expected} exactly. Approving payroll should take a deliberate act.`)),
  })
