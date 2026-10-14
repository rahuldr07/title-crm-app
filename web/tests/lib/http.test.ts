import { afterEach, describe, expect, it, vi } from 'vitest'
import { z } from 'zod/mini'
import { AppError } from '@/shared/lib/errors'
import { endSession, fetchMe } from '@/shared/lib/api'
import { http, onUnauthorized } from '@/shared/lib/http/client'
import { clearCsrf } from '@/shared/lib/http/csrf'
import { log } from '@/shared/lib/log'
import { headerOf, json, problem, serve } from './serve'

vi.mock('@/shared/lib/log', () => ({ log: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() } }))

const failure = (p: Promise<unknown>) => p.then(() => null, (e: unknown) => e as AppError)

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.clearAllMocks()
  clearCsrf()
})

describe('the request', () => {
  it('goes to /api with cookies, and returns the parsed body or undefined for a 204', async () => {
    const calls = serve(json({ id: 'o1' }), new Response(null, { status: 204 }))
    expect(await http.get('/orders/o1')).toEqual({ id: 'o1' })
    expect(await http.del('/orders/o1', { csrf: false })).toBeUndefined()
    expect(calls.map((c) => [c.url, c.init.method, c.init.credentials])).toEqual([
      ['/api/orders/o1', 'GET', 'include'],
      ['/api/orders/o1', 'DELETE', 'include'],
    ])
  })

  it('sends a JSON body, X-Poll only when polling, and the tenant only when a caller passes one', async () => {
    const calls = serve(json({}), json({}), json({}))
    await http.post('/orders', { n: 1 }, { csrf: false })
    await http.get('/notifications', { poll: true })
    await fetchMe('t-1')
    expect(calls[0]?.init.body).toBe('{"n":1}')
    expect(headerOf(calls[0], 'content-type')).toBe('application/json')
    expect(headerOf(calls[0], 'x-tenant-id')).toBeNull()
    expect(headerOf(calls[0], 'x-poll')).toBeNull()
    expect(headerOf(calls[1], 'x-poll')).toBe('1')
    expect(headerOf(calls[1], 'content-type')).toBeNull()
    expect(headerOf(calls[2], 'x-tenant-id')).toBe('t-1')
  })

  it('parses the body with a schema and names the path that failed', async () => {
    serve(json({ items: [{ id: 'o1' }] }), json({ items: [{ id: 7 }] }))
    const schema = z.object({ items: z.array(z.object({ id: z.string() })) })
    expect(await http.get('/orders', { schema })).toEqual({ items: [{ id: 'o1' }] })
    const error = await failure(http.get('/orders', { schema }))
    expect(error).toMatchObject({ kind: 'server', message: 'The answer to GET /orders did not match the contract at items.0.id.' })
  })

  it('turns a body that is not JSON into a server error', async () => {
    serve(new Response('<!doctype html>', { status: 200, headers: { 'x-request-id': 'req_html' } }))
    expect(await failure(http.get('/orders'))).toMatchObject({ kind: 'server', requestId: 'req_html' })
  })

  it('times out after 8 s', async () => {
    vi.useFakeTimers()
    serve('hang')
    const error = failure(http.post('/orders', {}, { csrf: false }))
    await vi.advanceTimersByTimeAsync(7_999)
    await vi.advanceTimersByTimeAsync(1)
    expect(await error).toMatchObject({ kind: 'timeout', status: 0 })
  })
})

describe('retries', () => {
  it('retries a GET on a network error and a 503, after 300 ms then 900 ms', async () => {
    vi.useFakeTimers()
    vi.spyOn(Math, 'random').mockReturnValue(0)
    const calls = serve(new TypeError('fetch failed'), problem(503), json({ ok: true }))
    const answer = http.get('/orders')
    await vi.advanceTimersByTimeAsync(299)
    expect(calls).toHaveLength(1)
    await vi.advanceTimersByTimeAsync(1)
    expect(calls).toHaveLength(2)
    await vi.advanceTimersByTimeAsync(899)
    expect(calls).toHaveLength(2)
    await vi.advanceTimersByTimeAsync(1)
    expect(await answer).toEqual({ ok: true })
    expect(calls).toHaveLength(3)
  })

  it('adds up to 100 ms of jitter', async () => {
    vi.useFakeTimers()
    vi.spyOn(Math, 'random').mockReturnValue(0.5)
    const calls = serve(problem(502), json({}))
    const answer = http.get('/orders')
    await vi.advanceTimersByTimeAsync(349)
    expect(calls).toHaveLength(1)
    await vi.advanceTimersByTimeAsync(1)
    await answer
    expect(calls).toHaveLength(2)
  })

  it('gives up after three attempts, a GET timing out each time', async () => {
    vi.useFakeTimers()
    const calls = serve('hang', 'hang', 'hang')
    const error = failure(http.get('/orders'))
    await vi.runAllTimersAsync()
    expect(await error).toMatchObject({ kind: 'timeout' })
    expect(calls).toHaveLength(3)
  })

  it("honours a 429's Retry-After, and gives up when it is longer than 10 s", async () => {
    vi.useFakeTimers()
    const calls = serve(problem(429, {}, { 'retry-after': '2' }), json({ ok: 1 }), problem(429, { code: 'auth.too_many_attempts' }, { 'retry-after': '3600' }))
    const answer = http.get('/orders')
    await vi.advanceTimersByTimeAsync(1_999)
    expect(calls).toHaveLength(1)
    await vi.advanceTimersByTimeAsync(1)
    expect(await answer).toEqual({ ok: 1 })
    expect(await failure(http.get('/orders'))).toMatchObject({ status: 429, retryAfter: 3600, code: 'auth.too_many_attempts' })
    expect(calls).toHaveLength(3)
  })

  it('does not retry a 4xx, a 500 or a probe', async () => {
    const calls = serve(problem(404), problem(500), new TypeError('fetch failed'))
    expect(await failure(http.get('/orders/x'))).toMatchObject({ kind: 'notFound', requestId: 'req_404' })
    expect(await failure(http.get('/orders'))).toMatchObject({ kind: 'server' })
    expect(await failure(fetchMe(null))).toMatchObject({ kind: 'network' })
    expect(calls).toHaveLength(3)
  })

  it('never retries a write', async () => {
    const calls = serve(problem(503), new TypeError('fetch failed'), 'hang')
    expect(await failure(http.post('/orders', {}, { csrf: false }))).toMatchObject({ kind: 'server', status: 503 })
    expect(await failure(http.put('/orders/o1', {}, { csrf: false }))).toMatchObject({ kind: 'network' })
    vi.useFakeTimers()
    const timedOut = failure(http.patch('/orders/o1', {}, { csrf: false }))
    await vi.runAllTimersAsync()
    expect(await timedOut).toMatchObject({ kind: 'timeout' })
    expect(calls).toHaveLength(3)
  })
})

describe('the cross-site token', () => {
  it('is fetched once, cached and sent on every unsafe method', async () => {
    const calls = serve(json({ token: 'tok-1' }), json({}), json({}), json({}))
    await http.post('/orders', {})
    await http.patch('/orders/o1', {})
    await http.get('/orders')
    expect(calls.map((c) => `${c.init.method} ${c.url}`)).toEqual(['GET /api/auth/csrf', 'POST /api/orders', 'PATCH /api/orders/o1', 'GET /api/orders'])
    expect(headerOf(calls[1], 'x-csrf-token')).toBe('tok-1')
    expect(headerOf(calls[2], 'x-csrf-token')).toBe('tok-1')
    expect(headerOf(calls[3], 'x-csrf-token')).toBeNull()
  })

  it('is fetched again once when the server says it is bad, and the write is retried once', async () => {
    const calls = serve(json({ token: 'old' }), problem(403, { code: 'auth.csrf' }), json({ token: 'new' }), json({ id: 'o9' }))
    expect(await http.post('/orders', {})).toEqual({ id: 'o9' })
    expect(headerOf(calls[3], 'x-csrf-token')).toBe('new')
  })

  it('does not loop when the fresh token is refused too', async () => {
    const calls = serve(json({ token: 'a' }), problem(403, { code: 'auth.csrf' }), json({ token: 'b' }), problem(403, { code: 'auth.csrf' }))
    expect(await failure(http.post('/orders', {}))).toMatchObject({ kind: 'forbidden', code: 'auth.csrf' })
    expect(calls).toHaveLength(4)
  })

  it('is not refetched for any other 403', async () => {
    const calls = serve(json({ token: 'a' }), problem(403, { code: 'auth.forbidden', detail: 'Approving needs pricing.' }))
    expect(await failure(http.post('/payruns/1/approve', {}))).toMatchObject({ message: 'Approving needs pricing.' })
    expect(calls).toHaveLength(2)
  })

  it('is forgotten on sign-out', async () => {
    const calls = serve(json({ token: 'a' }), json({}), json({}), json({ token: 'b' }), json({}))
    await http.post('/orders', {})
    await endSession()
    await http.post('/orders', {})
    expect(headerOf(calls[2], 'x-csrf-token')).toBeNull()
    expect(calls[3]?.url).toBe('/api/auth/csrf')
    expect(headerOf(calls[4], 'x-csrf-token')).toBe('b')
  })
})

describe('a 401', () => {
  it('calls the one unauthorized hook with the error, telling idle from expired', async () => {
    const seen: [string | null, boolean][] = []
    const off = onUnauthorized((e) => seen.push([e.code, e.idle]))
    serve(problem(401, { code: 'auth.session_idle' }), problem(401, { code: 'auth.session_expired' }), problem(401, { code: 'auth.signed_out' }))
    expect(await failure(http.get('/orders'))).toMatchObject({ kind: 'unauthorized', message: 'Refused with 401.' })
    await failure(http.get('/orders'))
    off()
    await failure(http.get('/orders'))
    expect(seen).toEqual([
      ['auth.session_idle', true],
      ['auth.session_expired', false],
    ])
  })

  it('that only asks for a fresh identity check does not end the session', async () => {
    const hook = vi.fn()
    const off = onUnauthorized(hook)
    serve(problem(401, { code: 'auth.step_up_required' }))
    expect(await failure(http.post('/staff/s1/pay/reveal', { field: 'pan' }, { csrf: false }))).toMatchObject({ code: 'auth.step_up_required', stepUp: true })
    off()
    expect(hook).not.toHaveBeenCalled()
  })

  it('on a probe is an answer, not a lost session', async () => {
    const hook = vi.fn()
    const off = onUnauthorized(hook)
    serve(problem(401))
    expect(await failure(fetchMe(null))).toMatchObject({ kind: 'unauthorized' })
    off()
    expect(hook).not.toHaveBeenCalled()
  })
})

describe('a failed request', () => {
  it('is logged by method, path, status, code and request id, never by its body', async () => {
    serve(problem(503, { code: 'busy', detail: 'Asha PAN ABCDE1234F' }), problem(409, { code: 'orders.status_changed' }), new TypeError('fetch failed'))
    await failure(http.post('/orders', { pan: 'ABCDE1234F' }, { csrf: false }))
    await failure(http.post('/orders/o1/finish', {}, { csrf: false }))
    await failure(http.put('/orders/o1', {}, { csrf: false }))
    expect(vi.mocked(log.warn).mock.calls).toEqual([
      ['POST /orders failed', { status: 503, code: 'busy' }, { requestId: 'req_503' }],
      ['PUT /orders/o1 failed', { status: 0, code: null }, { requestId: undefined }],
    ])
    expect(vi.mocked(log.info).mock.calls).toEqual([['POST /orders/o1/finish failed', { status: 409, code: 'orders.status_changed' }, { requestId: 'req_409' }]])
  })
})
