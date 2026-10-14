import { z } from 'zod/mini'
import { AppError } from '@/shared/lib/errors'

export const PASSWORD_MIN = 12

export type LinkPurpose = 'invite' | 'reset' | 'recovery'

export type LinkState =
  | { kind: 'checking' }
  | { kind: 'ready'; factorNeeded: boolean }
  | { kind: 'expired'; renewable: boolean }
  | { kind: 'renewed' }
  | { kind: 'failed'; message: string }

export function tokenFromHash(hash: string): string {
  try {
    return decodeURIComponent(hash.replace(/^#/, '')).trim()
  } catch {
    return ''
  }
}

export const linkExpired = (error: unknown): boolean => error instanceof AppError && error.code === 'auth.link_expired'

export type Strength = { level: 0 | 1 | 2 | 3; label: string }

export function strengthOf(password: string): Strength {
  if (!password) return { level: 0, label: `Use at least ${PASSWORD_MIN} characters.` }
  if (password.length < PASSWORD_MIN) {
    const more = PASSWORD_MIN - password.length
    return { level: 0, label: `${more} more character${more === 1 ? '' : 's'} to go.` }
  }
  const words = password.split(/[\s\-_.,]+/).filter((w) => w.length > 1).length
  const classes = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((r) => r.test(password)).length
  if (words >= 3 || password.length >= 20) return { level: 3, label: 'Long enough to be strong. Avoid your name, email or company.' }
  if (classes >= 3 && password.length >= 14) return { level: 2, label: 'Fair. A few unrelated words make a stronger one.' }
  return { level: 1, label: 'Easy to guess. A few unrelated words make a strong password.' }
}

export const newPasswordSchema = z
  .object({
    password: z.string().check(z.minLength(PASSWORD_MIN, `A password is at least ${PASSWORD_MIN} characters long.`)),
    confirm: z.string(),
  })
  .check(z.refine((v) => v.password === v.confirm, { message: 'The two passwords do not match.', path: ['confirm'] }))

export const recoverySchema = z
  .object({
    current: z.string().check(z.minLength(1, 'Enter your current password.')),
    password: z.string().check(z.minLength(PASSWORD_MIN, `A password is at least ${PASSWORD_MIN} characters long.`)),
    confirm: z.string(),
  })
  .check(z.refine((v) => v.password === v.confirm, { message: 'The two passwords do not match.', path: ['confirm'] }))

export const emailSchema = z.object({
  email: z.string().check(z.refine((v) => /^\S+@\S+\.\S+$/.test(v.trim()), 'Enter your work email.')),
})
