import { AppError, errorFor } from './errors'

const REQUEST_TIMEOUT_MS = 8_000

async function send(url: string, init: RequestInit): Promise<Response> {
  const abort = new AbortController()
  const timer = setTimeout(() => abort.abort(), REQUEST_TIMEOUT_MS)
  try {
    return await fetch(url, { ...init, signal: abort.signal })
  } catch {
    if (abort.signal.aborted) throw new AppError('timeout')
    throw new AppError('network')
  } finally {
    clearTimeout(timer)
  }
}

async function request<T>(path: string, tenantId: string | null, init?: RequestInit): Promise<T> {
  const res = await send(`/api${path}`, {
    ...init,
    credentials: 'include',
    headers: {
      ...(init?.body ? { 'content-type': 'application/json' } : {}),
      ...(tenantId ? { 'x-tenant-id': tenantId } : {}),
      ...init?.headers,
    },
  })

  if (!res.ok) {
    const detail = await res
      .json()
      .then((b: { error?: string }) => b.error)
      .catch(() => null)
    throw errorFor(res.status, detail)
  }

  if (res.status === 204) return undefined as T
  return res.json() as Promise<T>
}

const api = {
  get: <T>(path: string, tenantId: string | null) => request<T>(path, tenantId),
  post: <T>(path: string, tenantId: string | null, body: unknown) =>
    request<T>(path, tenantId, { method: 'POST', body: JSON.stringify(body) }),
}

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

export const fetchMe = (tenantId: string | null) => api.get<Me>('/me', tenantId)
export const fetchMemberships = (tenantId: string | null) =>
  api.get<Membership[]>('/memberships', tenantId)

export async function startSession(email: string, password: string, rememberMe = true): Promise<void> {
  const res = await send('/api/auth/sign-in/email', {
    method: 'POST',
    credentials: 'include',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password, rememberMe }),
  })
  if (!res.ok) {
    const detail = await res
      .json()
      .then((b: { message?: string; error?: string }) => b.message ?? b.error)
      .catch(() => null)
    if (res.status === 404) throw new AppError('notFound', 'The sign-in service is not reachable.', 404)
    throw errorFor(res.status, detail ?? 'That email and password did not match.')
  }
}

export async function endSession(): Promise<void> {
  await send('/api/auth/sign-out', { method: 'POST', credentials: 'include' }).catch(() => null)
}
