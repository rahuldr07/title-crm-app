import { AppError } from '@/shared/lib/errors'
import type { SignInStep } from '@/domain/auth/auth.api'

export type Stage =
  | { kind: 'password' }
  | { kind: 'company'; companies: string[] }
  | { kind: 'code'; email: string }
  | { kind: 'factor' }

export const CODE_LENGTH = 6
export const RESEND_SECONDS = 60

export const companiesIn = (error: unknown): string[] =>
  error instanceof AppError && error.code === 'auth.choose_company'
    ? (error.fields.company ?? '')
        .split(',')
        .map((c) => c.trim())
        .filter(Boolean)
    : []

export const noService = (error: unknown): boolean =>
  !(error instanceof AppError) || ['network', 'timeout', 'notFound', 'server'].includes(error.kind)

export function sentence(error: unknown, fallback: string): string {
  if (!(error instanceof AppError)) return fallback
  if (error.code === 'auth.too_many_attempts' || error.code === 'auth.sent_recently') {
    const wait = error.retryAfter
    return wait ? `${error.message} Try again in ${waitText(wait)}.` : error.message
  }
  if (error.code === 'auth.challenge_expired') return 'That sign-in timed out. Enter your password again.'
  if (error.code === 'auth.second_factor_failed') return 'That code did not match, or it has expired. Check the latest email and try again.'
  return error.message || fallback
}

function waitText(seconds: number): string {
  if (seconds < 60) return `${seconds} second${seconds === 1 ? '' : 's'}`
  const minutes = Math.ceil(seconds / 60)
  return `${minutes} minute${minutes === 1 ? '' : 's'}`
}

export const nextStage = (step: SignInStep, email: string): Stage => {
  if (step === 'email_code') return { kind: 'code', email }
  if (step === 'signed_in') return { kind: 'password' }
  return { kind: 'factor' }
}

export const digitsOnly = (raw: string): string => raw.replace(/\D/g, '').slice(0, CODE_LENGTH)

export function maskEmail(email: string): string {
  const [user = '', domain = ''] = email.split('@')
  if (!domain) return email
  const shown = user.length <= 2 ? (user[0] ?? '') : `${user.slice(0, 2)}`
  return `${shown}${'•'.repeat(Math.max(2, Math.min(6, user.length - shown.length)))}@${domain}`
}

export const companyLabel = (slug: string): string =>
  slug
    .split(/[-_]/)
    .filter(Boolean)
    .map((w) => w[0]?.toUpperCase() + w.slice(1))
    .join(' ')
