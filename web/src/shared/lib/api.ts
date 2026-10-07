import { AppError, messageFor } from './errors'
import { http } from './http/client'
import { clearCsrf } from './http/csrf'

export interface Membership {
  id: string
  slug: string
  name: string
  plan: string
  state: string
  personId: string
  current: boolean
}

export interface Me {
  person: {
    id: string
    ref: string
    name: string
    email: string
    capacity: number
    availability: string
    shift: string
    active: boolean
  } | null
  tenant: { id: string; slug: string; name: string; plan: string; state: string } | null
  settings: { dateFormat: string; slaBufferPct: number; onTimeTarget: number } | null
  capabilities: string[]
}

export const fetchMe = (tenant: string | null) => http.get<Me>('/me', { tenant, probe: true })
export const fetchMemberships = (tenant: string | null) => http.get<Membership[]>('/memberships', { tenant, probe: true })

export async function startSession(email: string, password: string, rememberMe = true): Promise<void> {
  try {
    await http.post('/auth/sign-in/email', { email, password, rememberMe }, { probe: true, csrf: false })
  } catch (e) {
    if (!(e instanceof AppError) || e.status === 0) throw e
    if (e.status === 404) throw new AppError('notFound', 'The sign-in service is not reachable.', 404)
    if (e.message === messageFor(e.kind)) throw new AppError(e.kind, 'That email and password did not match.', e.status)
    throw e
  }
  clearCsrf()
}

export async function endSession(): Promise<void> {
  await http.post('/auth/sign-out', undefined, { probe: true, csrf: false }).catch(() => null)
  clearCsrf()
}
