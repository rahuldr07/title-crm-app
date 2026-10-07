import { vi } from 'vitest'

type Answer = Response | Error | 'hang'

interface Call {
  url: string
  init: RequestInit
}

export const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } })

export const problem = (status: number, extra: Record<string, unknown> = {}, headers: Record<string, string> = {}) =>
  json(
    { type: '/problems/x', title: 'Refused', status, detail: `Refused with ${status}.`, instance: '/api/x', ...extra },
    status,
    { 'content-type': 'application/problem+json', 'x-request-id': `req_${status}`, ...headers },
  )

const hang = (init: RequestInit) =>
  new Promise<Response>((_, reject) => {
    init.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')))
  })

export function serve(...answers: Answer[]): Call[] {
  const calls: Call[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init: RequestInit) => {
      calls.push({ url, init })
      const next = answers.shift() ?? json({})
      if (next === 'hang') return hang(init)
      return next instanceof Error ? Promise.reject(next) : Promise.resolve(next)
    }),
  )
  return calls
}

export const headerOf = (call: Call | undefined, name: string) => new Headers(call?.init.headers).get(name)
