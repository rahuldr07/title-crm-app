import { z } from 'zod/mini'
import { http } from '@/shared/lib/http/client'
import { clearCsrf } from '@/shared/lib/http/csrf'
import { AppError } from '@/shared/lib/errors'

const Step = z.object({ next: z.string(), methods: z.optional(z.array(z.string())) })

const Proof = z.object({
  required: z.boolean(),
  challenge: z.nullable(z.object({ parameters: z.record(z.string(), z.unknown()), signature: z.string() })),
})

const LinkInfo = z.object({
  purpose: z.string(),
  renewable: z.optional(z.boolean()),
  methods: z.optional(z.array(z.string())),
  factor_needed: z.optional(z.boolean()),
})

const Impersonation = z.object({ by_name: z.string(), reason: z.string(), ends_at: z.string() })

const SupportAccess = z.object({
  id: z.string(),
  granted_by: z.string(),
  note: z.nullable(z.string()),
  expires_at: z.string(),
  revoked_at: z.nullable(z.string()),
  created_at: z.string(),
})

const Account = z.object({
  account_id: z.string(),
  tenant_id: z.string(),
  email: z.string(),
  name: z.string(),
  company: z.string(),
  company_name: z.string(),
  session_id: z.string(),
  remember: z.boolean(),
  expires_at: z.string(),
  idle_minutes: z.number(),
  capabilities: z.array(z.string()),
  withheld: z.array(z.string()),
  impersonation: z.optional(z.nullable(Impersonation)),
})

const Session = z.object({
  id: z.string(),
  method: z.string(),
  device: z.string(),
  ip_address: z.nullable(z.string()),
  remember: z.boolean(),
  created_at: z.string(),
  last_seen_at: z.string(),
  expires_at: z.string(),
  current: z.boolean(),
  locked: z.boolean(),
})

const SecurityEvent = z.object({
  id: z.string(),
  kind: z.string(),
  account_id: z.nullable(z.string()),
  account_email: z.nullable(z.string()),
  account_name: z.nullable(z.string()),
  detail: z.record(z.string(), z.unknown()),
  ip_address: z.nullable(z.string()),
  device: z.nullable(z.string()),
  session_id: z.nullable(z.string()),
  request_id: z.nullable(z.string()),
  at: z.string(),
})

const EventPage = z.object({
  events: z.array(SecurityEvent),
  next_before_at: z.nullable(z.string()),
  next_before_id: z.nullable(z.string()),
})

export type SignInStep = 'signed_in' | 'email_code' | 'second_factor' | 'enrol_second_factor'
export type Account = z.infer<typeof Account>
export type Session = z.infer<typeof Session>
export type SecurityEvent = z.infer<typeof SecurityEvent>
export type EventPage = z.infer<typeof EventPage>

export interface Cursor {
  before_at: string
  before_id: string
}

export interface LogFilter {
  account_id?: string
  kind?: string
  since?: string
  until?: string
}

const STEPS: readonly SignInStep[] = ['signed_in', 'email_code', 'second_factor', 'enrol_second_factor']

const stepOf = (next: string): SignInStep => STEPS.find((s) => s === next) ?? 'second_factor'

const query = (values: Record<string, string | number | undefined>) => {
  const kept = Object.entries(values).filter((e): e is [string, string | number] => e[1] !== undefined && e[1] !== '')
  return kept.length ? `?${new URLSearchParams(kept.map(([k, v]) => [k, String(v)])).toString()}` : ''
}

const anonymous = { probe: true, csrf: false } as const

type ProofPurpose = 'sign_in' | 'reset' | 'recovery'

async function proofFor(purpose: ProofPurpose): Promise<string | undefined> {
  try {
    const found = await http.get(`/auth/proof-challenge${query({ purpose })}`, { ...anonymous, schema: Proof })
    if (!found.required || !found.challenge) return undefined
    const { solveProof } = await import('./proof')
    return await solveProof(found.challenge)
  } catch {
    return undefined
  }
}

const proofNeeded = (error: unknown): boolean => error instanceof AppError && error.code === 'auth.proof_required'

export async function signIn(email: string, password: string, remember: boolean, company?: string): Promise<SignInStep> {
  clearCsrf()
  const body = { email, password, remember, ...(company ? { company } : {}) }
  const post = (proof?: string) =>
    http.post('/auth/sign-in/password', proof ? { ...body, proof } : body, { ...anonymous, schema: Step })
  try {
    return stepOf((await post()).next)
  } catch (error) {
    if (!proofNeeded(error)) throw error
  }
  return stepOf((await post(await proofFor('sign_in'))).next)
}

export async function confirmEmailCode(code: string): Promise<SignInStep> {
  const step = await http.post('/auth/sign-in/email-code', { code }, { ...anonymous, schema: z.object({ next: z.optional(z.string()) }) })
  clearCsrf()
  return stepOf(step.next ?? 'signed_in')
}

export const resendEmailCode = () => http.post('/auth/sign-in/email-code/resend', undefined, anonymous)

export const fetchAccount = () => http.get('/auth/me', { probe: true, schema: Account })

export const pollAccount = () => http.get('/auth/me', { probe: true, poll: true, schema: Account })

export async function signOut(): Promise<void> {
  try {
    await http.post('/auth/sign-out', undefined, anonymous)
  } catch (error) {
    if (!(error instanceof AppError && error.status === 401)) throw error
  }
  clearCsrf()
}

export async function unlock(password: string): Promise<void> {
  await http.post('/auth/unlock/password', { password }, anonymous)
  clearCsrf()
}

export const fetchSessions = () => http.get('/auth/sessions', { schema: z.array(Session) })

export const revokeSession = (id: string) => http.post(`/auth/sessions/${encodeURIComponent(id)}/revoke`, undefined, { schema: Step })

export const signOutOthers = () => http.post('/auth/sessions/sign-out-others', undefined, { schema: z.object({ revoked: z.number() }) })

export async function signOutEverywhere(): Promise<void> {
  await http.post('/auth/sign-out-everywhere', undefined, { schema: Step })
  clearCsrf()
}

export const fetchHistory = (cursor?: Cursor, limit = 25) =>
  http.get(`/auth/sign-ins${query({ ...cursor, limit })}`, { schema: EventPage })

export const fetchSecurityLog = (filter: LogFilter, cursor?: Cursor, limit = 50) =>
  http.get(`/auth/security-events${query({ ...filter, ...cursor, limit })}`, { schema: EventPage })

export const cursorOf = (page: EventPage): Cursor | null =>
  page.next_before_at && page.next_before_id ? { before_at: page.next_before_at, before_id: page.next_before_id } : null

export const checkLink = (token: string) => http.post('/auth/links/check', { token }, { ...anonymous, schema: LinkInfo })

export const acceptInvite = (token: string, password: string) =>
  http.post('/auth/invite/accept', { token, password }, { ...anonymous, schema: Step })

export const renewInvite = (token: string) => http.post('/auth/invite/renew', { token }, { ...anonymous, schema: Step })

export const requestPasswordReset = async (email: string) =>
  http.post('/auth/password-reset', { email, proof: await proofFor('reset') }, { ...anonymous, schema: Step })

export const completePasswordReset = (token: string, password: string) =>
  http.post('/auth/password-reset/complete', { token, password }, { ...anonymous, schema: Step })

export const completeRecovery = (token: string, currentPassword: string, password: string) =>
  http.post('/auth/recovery/complete', { token, current_password: currentPassword, password }, { ...anonymous, schema: Step })

export const endImpersonation = async (): Promise<void> => {
  await http.post('/auth/impersonation/end', undefined, { schema: Step })
  clearCsrf()
}

export const fetchSupportAccess = () => http.get('/auth/support-access', { schema: z.array(SupportAccess) })

export const grantSupportAccess = (body: { hours?: number; note?: string }) =>
  http.post('/auth/support-access/grant', body, { schema: SupportAccess })

export const revokeSupportAccess = () => http.post('/auth/support-access/revoke', undefined, { schema: z.object({ revoked: z.number() }) })
