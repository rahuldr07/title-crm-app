import { describe, expect, it } from 'vitest'
import { parseLastSeen } from '@/domain/auth/lastSeen'
import { noService, sentence, tooManyCodes, wrongStep } from '@/features/auth/sign-in/signInFlow'
import { AppError } from '@/shared/lib/errors'

describe('parseLastSeen', () => {
  it('reads what was kept and nothing else', () => {
    const raw = JSON.stringify({ account_id: 'a', tenant_id: 't', email: 'e@x.co', name: 'N', company_name: 'C', token: 'x' })
    expect(parseLastSeen(raw)).toEqual({ account_id: 'a', tenant_id: 't', email: 'e@x.co', name: 'N', company_name: 'C' })
  })
  it('rejects a missing, mangled or short record', () => {
    expect(parseLastSeen(null)).toBeNull()
    expect(parseLastSeen('{')).toBeNull()
    expect(parseLastSeen('{"name":"N"}')).toBeNull()
  })
})

describe('noService', () => {
  it('is true only for a network or timeout failure before the server has answered', () => {
    expect(noService(new AppError('network'), false)).toBe(true)
    expect(noService(new AppError('timeout'), false)).toBe(true)
    expect(noService(new AppError('network'), true)).toBe(false)
  })
  it('is false for a server answer, however odd', () => {
    expect(noService(new AppError('notFound', undefined, 404), false)).toBe(false)
    expect(noService(new AppError('server', undefined, 500), false)).toBe(false)
    expect(noService(new Error('schema'), false)).toBe(false)
  })
  it('takes a 503 for no service only on a demo build, where the API has no database', () => {
    expect(noService(new AppError('server', undefined, 503), false, true)).toBe(true)
    expect(noService(new AppError('server', undefined, 503), false, false)).toBe(false)
    expect(noService(new AppError('server', undefined, 503), true, true)).toBe(false)
  })
})

describe('the sign-in step errors', () => {
  it('sends a stale step back to the password with the server’s sentence', () => {
    const stale = new AppError('conflict', 'That step does not belong to this sign-in; start again with your password.', 409, { code: 'auth.wrong_step' })
    expect(wrongStep(stale)).toBe('That step does not belong to this sign-in; start again with your password.')
    expect(wrongStep(new AppError('conflict', 'x', 409, { code: 'auth.other' }))).toBeNull()
    expect(wrongStep(new Error('x'))).toBeNull()
  })
  it('knows a code cap and words the wait', () => {
    const capped = new AppError('validation', 'Too many codes were sent.', 429, { code: 'auth.too_many_codes', retryAfter: 600 })
    expect(tooManyCodes(capped)).toBe(true)
    expect(tooManyCodes(new AppError('validation', 'x', 429, { code: 'auth.sent_recently' }))).toBe(false)
    expect(sentence(capped, 'fallback')).toBe('Too many codes were sent. Try again in 10 minutes.')
  })
})
