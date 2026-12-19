import type { AuthenticatorSetup, Factors } from '@/domain/auth/twoStep.api'
import { codeMatches, qrSvg } from '@/domain/auth/totp'
import { wallNow } from '@/shared/lib/clock'
import type { Backend } from './backend'

export const DEMO_SECRET = 'JBSWY3DPEHPK3PXPTITLECRMDEMOKEY2'

const DEMO_URI = `otpauth://totp/Title%20CRM:Demo%20account?secret=${DEMO_SECRET}&issuer=Title%20CRM`

const QR = '1fc2a94d57f105f27e2541175a902015d175fe72655d174e9021b5d1048ed409411fd5555557f00196033000105f9059cce0e3da0667ab0559fc16cde11a6f00124a0f7153270e219291d14cdb1af76604e21000f3a52bee16f20f9ed240d007a3fef8166011d3e551f985d4a7911461f094eaf0993972ee881ae5adcf8941391554507610c6086a2cb0eb3862f27b0bf91ccfc131487ef1210c00598d7cb8e1fa89cc64fa1c5556d295614bf6ceca2a11e53dbc1f60015b3a55161fcbd57275a104c128691217451e9c7f8174e7a27487174260c71f610438c366551fdc451c8dc'

export const MISMATCH = "That code does not match the new authenticator; check your phone's clock and try again."

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'

function demoCode(): string {
  const picks = crypto.getRandomValues(new Uint8Array(16))
  const raw = [...picks].map((b) => LETTERS[b % 32] ?? 'A').join('')
  return raw.match(/.{4}/g)?.join('-') ?? raw
}

export function demoBackend(): Backend {
  let factors: Factors = { authenticator: false, passkeys: [], recovery_codes_left: 0 }
  return {
    factors: () => Promise.resolve(factors),
    start: (): Promise<AuthenticatorSetup> => Promise.resolve({ secret: DEMO_SECRET, uri: DEMO_URI, qr_svg: qrSvg(41, QR) }),
    confirm: async (code) => {
      if (!(await codeMatches(DEMO_SECRET, code, wallNow().getTime()))) throw new Error(MISMATCH)
      factors = { ...factors, authenticator: true }
      return factors
    },
    remove: () => {
      factors = { ...factors, authenticator: false, recovery_codes_left: 0 }
      return Promise.resolve(factors)
    },
    codes: () => {
      const codes = Array.from({ length: 10 }, demoCode)
      factors = { ...factors, recovery_codes_left: codes.length }
      return Promise.resolve(codes)
    },
  }
}
