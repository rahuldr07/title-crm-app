import { describe, expect, it } from 'vitest'
import { messageFor } from '@/shared/lib/errors'
import { problemOf } from '@/shared/lib/http/problem'
import { json, problem } from './serve'

describe('problemOf', () => {
  it('reads every member of a problem+json answer and the request id the server sent', async () => {
    const error = await problemOf(
      problem(409, {
        detail: 'The order moved to Typing QC after you opened it.',
        code: 'orders.over_target',
        request_id: 'req_body',
        fields: { due: 'Pick a date.' },
        confirm: ['orders.over_target'],
      }),
    )
    expect(error).toMatchObject({
      kind: 'conflict',
      status: 409,
      message: 'The order moved to Typing QC after you opened it.',
      code: 'orders.over_target',
      requestId: 'req_409',
      fields: { due: 'Pick a date.' },
      confirm: ['orders.over_target'],
      retryAfter: null,
    })
  })

  it('takes the request id from the body when the header is missing, and Retry-After in seconds', async () => {
    const error = await problemOf(json({ detail: 'Slow down.', request_id: 'req_body' }, 429, { 'retry-after': '7' }))
    expect(error).toMatchObject({ kind: 'validation', requestId: 'req_body', retryAfter: 7 })
    expect((await problemOf(json({}, 429, { 'retry-after': 'Wed, 21 Oct 2026 07:28:00 GMT' }))).retryAfter).toBeNull()
  })

  it("reads the old prototype's { error } and { message } bodies", async () => {
    expect((await problemOf(json({ error: 'No workspace header.' }, 400))).message).toBe('No workspace header.')
    expect((await problemOf(json({ message: 'Invalid email or password' }, 401))).message).toBe('Invalid email or password')
  })

  it('falls back to the sentence for its kind on an empty or non-JSON body', async () => {
    expect(await problemOf(new Response(null, { status: 403 }))).toMatchObject({ kind: 'forbidden', message: messageFor('forbidden'), code: null })
    expect(await problemOf(new Response('<html>Bad gateway</html>', { status: 502 }))).toMatchObject({ kind: 'server', message: messageFor('server') })
    expect((await problemOf(new Response('gone', { status: 404 }))).kind).toBe('notFound')
  })

  it("names a 403's capability from the problem's detail", async () => {
    const error = await problemOf(problem(403, { detail: 'Approving a pay run needs pricing.', code: 'auth.forbidden' }))
    expect(error).toMatchObject({ kind: 'forbidden', message: 'Approving a pay run needs pricing.' })
  })

  it('tells an idle session from an ended one', async () => {
    expect((await problemOf(problem(401, { code: 'auth.session_idle' }))).idle).toBe(true)
    expect((await problemOf(problem(401, { code: 'auth.session_expired' }))).idle).toBe(false)
  })
})
