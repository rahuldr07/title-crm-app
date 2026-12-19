import type { AuthenticatorSetup, Factors } from '@/domain/auth/twoStep.api'

export interface Backend {
  factors: () => Promise<Factors>
  start: () => Promise<AuthenticatorSetup>
  confirm: (code: string) => Promise<Factors>
  remove: () => Promise<Factors>
  codes: () => Promise<string[]>
}
