import { AppError } from '@/shared/lib/errors'

export type StepUpMethod = 'password' | 'code' | 'recovery'

export const STEP_UP_LABEL: Record<StepUpMethod, string> = {
  password: 'Password',
  code: 'Authenticator code',
  recovery: 'Recovery code',
}

export const needsStepUp = (e: unknown): boolean => e instanceof AppError && e.stepUp

export function stepUpProblem(method: StepUpMethod, value: string): string | null {
  const v = value.trim()
  if (!v) return `Enter your ${STEP_UP_LABEL[method].toLowerCase()}.`
  if (method === 'code' && !/^[0-9]{6}$/.test(v)) return 'An authenticator code is six digits.'
  return null
}

export function stepUpFault(e: unknown): string {
  if (e instanceof AppError && e.code === 'auth.second_factor_needed') return 'This account has a second factor, so confirm with an authenticator or recovery code instead of the password.'
  if (e instanceof AppError && e.status === 422) return 'That did not match. Check it and try again.'
  return e instanceof AppError ? e.message : 'Could not confirm it is you. Try again.'
}

export async function guarded<T>(confirm: () => Promise<boolean>, afterConfirm: () => Promise<unknown>, run: () => Promise<T>): Promise<T> {
  try {
    return await run()
  } catch (e) {
    if (!needsStepUp(e)) throw e
    if (!(await confirm())) throw e
    await afterConfirm()
    return await run()
  }
}
