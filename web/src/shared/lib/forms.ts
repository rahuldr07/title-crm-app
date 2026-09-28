import { z } from 'zod/mini'

export const EMAIL_ERROR = 'That email does not look right.'

const firstProblem = (schema: z.ZodMiniType, value: unknown): string | null =>
  schema.safeParse(value).error?.issues[0]?.message ?? null

const email = z.pipe(z.string().check(z.trim()), z.email())

export const isEmail = (v: string): boolean => email.safeParse(v).success

export const filled = (message: string) => z.string().check(z.trim(), z.minLength(1, message))

export const numberFrom = (read: (text: string) => number) => z.pipe(z.string(), z.transform((v) => read(v) || 0))

export const freshName = (required: string, taken: (name: string) => boolean, clash: (name: string) => string) =>
  filled(required).check(z.refine((v) => !taken(v), { error: (issue) => clash(String(issue.input)) }))

export function isDuplicateName<T>(
  existing: readonly T[],
  candidate: string,
  nameOf: (item: T) => string,
  isSameRecord: (item: T) => boolean = () => false,
): boolean {
  const wanted = candidate.trim().toLowerCase()
  return existing.some((item) => !isSameRecord(item) && nameOf(item).toLowerCase() === wanted)
}

const bank = z.object({
  acct: z
    .string()
    .check(
      z.trim(),
      z.minLength(1, 'No account number on file'),
      z.regex(/^\d{9,18}$/, 'Account number is not 9 to 18 digits'),
      z.refine((v) => !/^0+$/.test(v), 'Account number is a placeholder'),
    ),
  ifsc: z
    .string()
    .check(
      z.trim(),
      z.toUpperCase(),
      z.regex(/^[A-Z]{4}0[A-Z0-9]{6}$/, 'IFSC is not four letters, a zero and six more'),
      z.refine((v) => !v.startsWith('XXXX'), 'IFSC is a placeholder'),
    ),
})

export function bankIssue(b: { acct?: string; ifsc?: string } | undefined): { field: 'acct' | 'ifsc'; message: string } | null {
  const issue = bank.safeParse({ acct: b?.acct ?? '', ifsc: b?.ifsc ?? '' }).error?.issues[0]
  return issue ? { field: issue.path[0] === 'ifsc' ? 'ifsc' : 'acct', message: issue.message } : null
}

export const bankProblem = (b: { acct?: string; ifsc?: string } | undefined): string | null => bankIssue(b)?.message ?? null

const IDS = {
  pan: z.string().check(z.regex(/^[A-Z]{5}\d{4}[A-Z]$/, 'PAN is five letters, four digits and a letter')),
  uan: z.string().check(z.regex(/^\d{12}$/, 'UAN is 12 digits')),
  aadhaar: z.string().check(z.regex(/^[2-9]\d{3}\s?\d{4}\s?\d{4}$/, 'Aadhaar is 12 digits and does not start with 0 or 1')),
}

export function idProblem(kind: keyof typeof IDS, value: string): string | null {
  const v = value.trim().toUpperCase()
  return v ? firstProblem(IDS[kind], v) : null
}

export const yes = z.pipe(z.string(), z.transform((v) => v === '1'))
