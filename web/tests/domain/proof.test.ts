import { pbkdf2Sync } from 'node:crypto'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { confirmEmailCode, requestPasswordReset, signIn } from '@/domain/auth/auth.api'
import { clearCsrf } from '@/shared/lib/http/csrf'
import { json, problem, serve } from '../lib/serve'

afterEach(() => {
  vi.unstubAllGlobals()
  clearCsrf()
})

const NONCE = '00112233445566778899aabbccddeeff'
const SALT = 'ffeeddccbbaa99887766554433221100'
const COST = 20

function challenge() {
  const key = pbkdf2Sync(Buffer.concat([Buffer.from(NONCE, 'hex'), Buffer.from([0, 0, 0, 9])]), Buffer.from(SALT, 'hex'), COST, 32, 'sha256')
  const parameters = { algorithm: 'PBKDF2/SHA-256', cost: COST, data: {}, expiresAt: 9, keyLength: 32, keyPrefix: key.subarray(0, 16).toString('hex'), nonce: NONCE, salt: SALT }
  return { parameters, signature: 'sig', key }
}

const bodyOf = (call: { init: RequestInit } | undefined) => JSON.parse(String(call?.init.body)) as Record<string, unknown>

const solutionOf = (proof: unknown) => JSON.parse(atob(String(proof))) as { challenge: { signature: string }; solution: { counter: number; derivedKey: string } }

describe('the proof of work', () => {
  it('is fetched and sent with every password-reset request', async () => {
    const { parameters, signature, key } = challenge()
    const calls = serve(json({ required: true, challenge: { parameters, signature } }), json({ next: 'check_email' }))
    await requestPasswordReset('a@b.example')
    expect(calls.map((c) => [c.init.method, c.url])).toEqual([
      ['GET', '/api/auth/proof-challenge?purpose=reset'],
      ['POST', '/api/auth/password-reset'],
    ])
    const sent = bodyOf(calls[1])
    expect(sent.email).toBe('a@b.example')
    const answer = solutionOf(sent.proof)
    expect(answer.challenge.signature).toBe('sig')
    expect(answer.solution.derivedKey.startsWith(key.subarray(0, 16).toString('hex'))).toBe(true)
  })

  it('is asked for by sign-in only after the server answers proof_required, and then retried once', async () => {
    const { parameters, signature } = challenge()
    const calls = serve(
      problem(422, { code: 'auth.proof_required' }),
      json({ required: true, challenge: { parameters, signature } }),
      json({ next: 'signed_in', methods: [] }),
    )
    expect(await signIn('a@b.example', 'pw', false)).toBe('signed_in')
    expect(calls.map((c) => c.url)).toEqual(['/api/auth/sign-in/password', '/api/auth/proof-challenge?purpose=sign_in', '/api/auth/sign-in/password'])
    expect(bodyOf(calls[0]).proof).toBeUndefined()
    expect(typeof bodyOf(calls[2]).proof).toBe('string')
  })

  it('sends no proof when the server does not require one', async () => {
    const calls = serve(json({ required: false, challenge: null }), json({ next: 'check_email' }))
    await requestPasswordReset('a@b.example')
    expect(bodyOf(calls[1])).toEqual({ email: 'a@b.example' })
  })

  it('lets the email code lead on to enrolling a second factor', async () => {
    serve(json({ recovery_codes: [], next: 'enrol_second_factor' }), json({ recovery_codes: [], next: 'signed_in' }))
    expect(await confirmEmailCode('123456')).toBe('enrol_second_factor')
    expect(await confirmEmailCode('123456')).toBe('signed_in')
  })
})
