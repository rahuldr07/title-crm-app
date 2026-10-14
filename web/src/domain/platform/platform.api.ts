import { z } from 'zod/mini'
import { AppError, errorFor } from '@/shared/lib/errors'
import { problemOf } from '@/shared/lib/http/problem'

const Me = z.object({ account_id: z.string(), email: z.string(), name: z.string(), session_id: z.string(), expires_at: z.string(), idle_minutes: z.number() })

const Tenant = z.object({
  id: z.string(),
  slug: z.string(),
  name: z.string(),
  status: z.enum(['active', 'suspended']),
  plan: z.string(),
  seats: z.number(),
  seats_used: z.number(),
  created_at: z.string(),
  last_activity_at: z.nullable(z.string()),
})

const Options = z.object({ options: z.record(z.string(), z.unknown()) })


export interface ProvisionBody {
  slug: string
  name: string
  admin_email: string
  admin_name: string
  plan?: string
  seats?: number
}

let token: Promise<string> | null = null

async function send<T>(method: 'GET' | 'POST', path: string, body: unknown, schema?: z.ZodMiniType<T>): Promise<T> {
  const headers: Record<string, string> = body === undefined ? {} : { 'content-type': 'application/json' }
  if (method === 'POST' && path !== '/sign-in' && path !== '/sign-in/options') {
    token ??= send('GET', '/csrf', undefined, z.object({ token: z.string() })).then((r) => r.token)
    headers['x-csrf-token'] = await token.catch((e: unknown) => {
      token = null
      throw e
    })
  }
  let res: Response
  try {
    res = await fetch(`/api/platform${path}`, { method, credentials: 'include', headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }) })
  } catch {
    throw new AppError('network')
  }
  if (!res.ok) throw await problemOf(res).catch(() => errorFor(res.status))
  const text = res.status === 204 ? '' : await res.text()
  const data: unknown = text ? JSON.parse(text) : undefined
  if (!schema) return data as T
  const parsed = schema.safeParse(data)
  if (!parsed.success) throw new AppError('server', `The answer to ${path} did not match the contract.`, res.status)
  return parsed.data
}

const toBuffer = (b64url: string): ArrayBuffer => {
  const pad = '='.repeat((4 - (b64url.length % 4)) % 4)
  const raw = atob((b64url + pad).replace(/-/g, '+').replace(/_/g, '/'))
  return Uint8Array.from(raw, (c) => c.charCodeAt(0)).buffer
}

const toText = (buf: ArrayBuffer): string =>
  btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')

export const passkeyUnavailable = (): boolean => typeof window === 'undefined' || !('PublicKeyCredential' in window) || !navigator.credentials

export async function signInWithPasskey(email: string): Promise<void> {
  token = null
  const { options } = await send('POST', '/sign-in/options', { email }, Options)
  const allow = Array.isArray(options.allowCredentials) ? (options.allowCredentials as { id: string; type: 'public-key' }[]) : []
  const got = await navigator.credentials.get({
    publicKey: {
      challenge: toBuffer(String(options.challenge)),
      rpId: String(options.rpId),
      timeout: typeof options.timeout === 'number' ? options.timeout : 60000,
      userVerification: 'required',
      allowCredentials: allow.map((c) => ({ type: c.type, id: toBuffer(c.id) })),
    },
  })
  if (!(got instanceof PublicKeyCredential) || !(got.response instanceof AuthenticatorAssertionResponse)) throw new AppError('validation', 'No passkey was given.')
  const r = got.response
  const credential = {
    id: got.id,
    rawId: toText(got.rawId),
    type: got.type,
    response: {
      clientDataJSON: toText(r.clientDataJSON),
      authenticatorData: toText(r.authenticatorData),
      signature: toText(r.signature),
      ...(r.userHandle ? { userHandle: toText(r.userHandle) } : {}),
    },
    clientExtensionResults: got.getClientExtensionResults(),
  }
  await send('POST', '/sign-in', { email, credential })
  token = null
}

export const fetchPlatformMe = () => send('GET', '/me', undefined, Me)

export async function platformSignOut(): Promise<void> {
  await send('POST', '/sign-out', undefined)
  token = null
}

export const fetchTenants = () => send('GET', '/tenants', undefined, z.array(Tenant))

export const provisionTenant = (body: ProvisionBody) => send('POST', '/tenants/add', body, Tenant)
