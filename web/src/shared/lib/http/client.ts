import { z } from 'zod/mini'
import { AppError } from '@/shared/lib/errors'
import { log } from '@/shared/lib/log'
import { clearCsrf, csrfToken } from './csrf'
import { problemOf } from './problem'

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'

export interface RequestOptions<T> {
  schema?: z.ZodMiniType<T>
  tenant?: string | null
  poll?: boolean
  probe?: boolean
  csrf?: boolean
  text?: boolean
  blob?: boolean
}

const BASE = '/api'
const TIMEOUT_MS = 8_000
const BACKOFF_MS = [300, 900]
const JITTER_MS = 100
const LONGEST_WAIT_S = 10
const RETRIED = new Set([429, 502, 503, 504])

let unauthorized: ((error: AppError) => void) | null = null

export function onUnauthorized(handler: (error: AppError) => void): () => void {
  unauthorized = handler
  return () => {
    if (unauthorized === handler) unauthorized = null
  }
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

async function once(url: string, init: RequestInit): Promise<Response | AppError> {
  const abort = new AbortController()
  const timer = setTimeout(() => abort.abort(), TIMEOUT_MS)
  try {
    return await fetch(url, { ...init, signal: abort.signal })
  } catch {
    return new AppError(abort.signal.aborted ? 'timeout' : 'network')
  } finally {
    clearTimeout(timer)
  }
}

function waitBefore(error: AppError, attempt: number): number | null {
  if (attempt >= BACKOFF_MS.length) return null
  if (error.status !== 0 && !RETRIED.has(error.status)) return null
  if (error.retryAfter !== null) return error.retryAfter <= LONGEST_WAIT_S ? error.retryAfter * 1000 : null
  return (BACKOFF_MS[attempt] ?? 0) + Math.random() * JITTER_MS
}

const csrf = () => request('GET', '/auth/csrf', undefined, { schema: z.object({ token: z.string() }) }).then((r) => r.token)

async function headersFor<T>(method: Method, body: unknown, opts: RequestOptions<T>): Promise<Record<string, string>> {
  return {
    ...(body === undefined ? {} : { 'content-type': 'application/json' }),
    ...(opts.tenant ? { 'x-tenant-id': opts.tenant } : {}),
    ...(opts.poll ? { 'x-poll': '1' } : {}),
    ...(method !== 'GET' && opts.csrf !== false ? { 'x-csrf-token': await csrfToken(csrf) } : {}),
  }
}

async function deliver<T>(method: Method, path: string, body: unknown, opts: RequestOptions<T>, renewed = false): Promise<Response> {
  const init: RequestInit = {
    method,
    credentials: 'include',
    headers: await headersFor(method, body, opts),
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  }
  for (let attempt = 0; ; attempt++) {
    const answer = await once(`${BASE}${path}`, init)
    if (answer instanceof Response && answer.ok) return answer
    const error = answer instanceof Response ? await problemOf(answer) : answer
    if (error.status === 401) clearCsrf()
    if (error.code === 'auth.csrf' && !renewed) {
      clearCsrf()
      return deliver(method, path, body, opts, true)
    }
    const wait = method === 'GET' && !opts.probe ? waitBefore(error, attempt) : null
    if (wait === null) throw error
    await sleep(wait)
  }
}

async function read<T>(res: Response, label: string, schema?: z.ZodMiniType<T>, text_ = false, blob = false): Promise<T> {
  if (blob) return (await res.blob()) as T
  if (text_) return (await res.text()) as T
  const facts = { requestId: res.headers.get('x-request-id') ?? undefined }
  const text = res.status === 204 ? '' : await res.text()
  let data: unknown
  try {
    data = text ? JSON.parse(text) : undefined
  } catch {
    throw new AppError('server', `The answer to ${label} was not JSON.`, res.status, facts)
  }
  if (!schema) return data as T
  const parsed = schema.safeParse(data)
  if (parsed.success) return parsed.data
  const at = parsed.error.issues[0]?.path.join('.') || 'its top level'
  throw new AppError('server', `The answer to ${label} did not match the contract at ${at}.`, res.status, facts)
}

async function request<T>(method: Method, path: string, body: unknown, opts: RequestOptions<T> = {}): Promise<T> {
  try {
    return await read(await deliver(method, path, body, opts), `${method} ${path}`, opts.schema, opts.text === true, opts.blob === true)
  } catch (e) {
    const error = e instanceof AppError ? e : new AppError('server')
    const level = error.status === 0 || error.status >= 500 ? 'warn' : 'info'
    log[level](`${method} ${path} failed`, { status: error.status, code: error.code }, { requestId: error.requestId ?? undefined })
    if (error.kind === 'unauthorized' && !opts.probe && !error.stepUp) unauthorized?.(error)
    throw error
  }
}

export const http = {
  get: <T>(path: string, opts?: RequestOptions<T>) => request<T>('GET', path, undefined, opts),
  post: <T>(path: string, body?: unknown, opts?: RequestOptions<T>) => request<T>('POST', path, body, opts),
  put: <T>(path: string, body?: unknown, opts?: RequestOptions<T>) => request<T>('PUT', path, body, opts),
  patch: <T>(path: string, body?: unknown, opts?: RequestOptions<T>) => request<T>('PATCH', path, body, opts),
  del: <T>(path: string, opts?: RequestOptions<T>) => request<T>('DELETE', path, undefined, opts),
}
