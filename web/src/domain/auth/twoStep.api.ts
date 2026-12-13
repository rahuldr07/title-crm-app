import { z } from 'zod/mini'
import { http } from '@/shared/lib/http/client'

const Passkey = z.object({ id: z.string(), name: z.string(), created_at: z.string(), last_used_at: z.nullable(z.string()) })

const Factors = z.object({ authenticator: z.boolean(), passkeys: z.array(Passkey), recovery_codes_left: z.number() })

const Setup = z.object({ secret: z.string(), uri: z.string(), qr_svg: z.string() })

const Codes = z.object({ recovery_codes: z.array(z.string()) })

export type Factors = z.infer<typeof Factors>

export type AuthenticatorSetup = z.infer<typeof Setup>

export const fetchFactors = () => http.get('/auth/second-factors', { schema: Factors })

export const startAuthenticator = () => http.post('/auth/second-factors/totp', undefined, { schema: Setup })

export const confirmAuthenticator = (code: string) => http.post('/auth/second-factors/totp/confirm', { code }, { schema: Factors })

export const removeAuthenticator = () => http.post('/auth/second-factors/totp/remove', undefined, { schema: Factors })

export const makeRecoveryCodes = () => http.post('/auth/second-factors/recovery-codes', undefined, { schema: Codes }).then((r) => r.recovery_codes)
