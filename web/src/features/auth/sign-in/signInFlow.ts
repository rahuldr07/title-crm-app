import { AppError, serviceDown } from '@/shared/lib/errors'
import { DEMO_IDENTITY } from '@/shared/lib/demo'
import type { SignInStep } from '@/domain/auth/auth.api'

export type Stage =
  | { kind: 'password'; notice?: string }
  | { kind: 'company'; companies: string[] }
  | { kind: 'code'; email: string }
  | { kind: 'factor'; enrol?: boolean }

export const CODE_LENGTH = 6
export const RESEND_SECONDS = 60

export const companiesIn = (error: unknown): string[] =>
  error instanceof AppError && error.code === 'auth.choose_company'
    ? (error.fields.company ?? '')
        .split(',')
        .map((c) => c.trim())
        .filter(Boolean)
    : []

const WRONG_STEP = 'auth.wrong_step'
const TOO_MANY_CODES = 'auth.too_many_codes'

export const wrongStep = (error: unknown): string | null =>
  error instanceof AppError && error.code === WRONG_STEP && error.status === 409
    ? error.message || 'That step does not belong to this sign-in. Start again with your password.'
    : null

export const tooManyCodes = (error: unknown): boolean =>
  error instanceof AppError && error.code === TOO_MANY_CODES

export const noService = (error: unknown, serverAnswered: boolean, demo = DEMO_IDENTITY): boolean =>
  !serverAnswered && serviceDown(error, demo)

const NO_MATCH = "That email and password didn't match. Try again, or reset your password."

export function signInRefusal(error: unknown): string | null {
  if (!(error instanceof AppError)) return null
  if (error.status === 429) return `Too many tries. Try again in ${waitText(error.retryAfter ?? 60)}.`
  return error.status === 401 && !error.idle ? NO_MATCH : null
}

export const CODE_MISSED = 'That code did not match, or it has expired. Check the newest email, or send a new code.'

export function sentence(error: unknown, fallback: string): string {
  if (!(error instanceof AppError)) return fallback
  if (error.code === 'auth.too_many_attempts' || error.code === 'auth.sent_recently' || error.code === TOO_MANY_CODES) {
    const wait = error.retryAfter
    return wait ? `${error.message} Try again in ${waitText(wait)}.` : error.message
  }
  if (error.code === 'auth.proof_required') return 'This browser could not be checked. Reload the page and try again.'
  if (error.code === 'auth.challenge_expired') return 'That sign-in timed out. Enter your password again.'
  if (error.code === 'auth.second_factor_failed') return CODE_MISSED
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
  return step === 'enrol_second_factor' ? { kind: 'factor', enrol: true } : { kind: 'factor' }
}

const digitsOnly = (raw: string): string => raw.normalize('NFKC').replace(/\D/g, '').slice(0, CODE_LENGTH)

const BLANK = ' '

const cellsOf = (code: string): string[] =>
  Array.from({ length: CODE_LENGTH }, (_, i) => (/^\d$/.test(code[i] ?? '') ? (code[i] ?? BLANK) : BLANK))

const joined = (cells: string[]): string => cells.join('').trimEnd()

export const isComplete = (code: string): boolean => /^\d+$/.test(code) && code.length === CODE_LENGTH

export const digitAt = (code: string, index: number): string => (/^\d$/.test(code[index] ?? '') ? (code[index] ?? '') : '')

export interface CodeEdit {
  code: string
  at: number
}

export function editCode(code: string, index: number, raw: string, typing = true): CodeEdit {
  const cells = cellsOf(code)
  const old = cells[index] ?? BLANK
  let digits = digitsOnly(raw)
  if (!digits) return { code, at: index }
  if (typing && digits.length === 2 && old !== BLANK) digits = digits[0] === old ? (digits[1] ?? '') : (digits[0] ?? '')
  const start = digits.length >= CODE_LENGTH ? 0 : index
  for (let i = 0; i < digits.length && start + i < CODE_LENGTH; i++) cells[start + i] = digits[i] ?? BLANK
  return { code: joined(cells), at: Math.min(start + digits.length, CODE_LENGTH - 1) }
}

export function clearCode(code: string, index: number): CodeEdit {
  const cells = cellsOf(code)
  const cut = cells[index] !== BLANK ? index : Math.max(0, index - 1)
  cells[cut] = BLANK
  return { code: joined(cells), at: cut }
}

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
