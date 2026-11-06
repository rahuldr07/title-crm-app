import { z } from 'zod/mini'
import { EMAIL_ERROR, freshName, isDuplicateName, isEmail, numberFrom, yes } from '@/shared/lib/forms'
import type { Client } from '@/data/types'

export const clientSchema = (clients: readonly Client[], name: string | undefined) =>
  z.object({
    n: freshName(
      'A client name is required.',
      (n) => isDuplicateName(clients, n, (x) => x.n, (x) => x.n === name),
      (n) => `There is already a client called ${n}.`,
    ),
    dn: z.string().check(
      z.trim(),
      z.toUpperCase(),
      z.minLength(1, 'A short code is required. It starts the client’s order-number prefixes.'),
      z.regex(/^[A-Z0-9]{2,6}$/, 'The code should be 2–6 letters or numbers, no spaces.'),
      z.superRefine((code, ctx) => {
        const clash = clients.find((x) => x.n !== name && x.dn === code)
        if (clash) ctx.addIssue({ code: 'custom', input: code, message: `${code} is already used by ${clash.n}.` })
      }),
    ),
    e: z.string().check(z.trim(), z.refine((v) => !v || isEmail(v), EMAIL_ERROR)),
    p: z.string().check(z.trim()),
    terms: z.string(),
    active: yes,
    deal: numberFrom(parseFloat),
  })
