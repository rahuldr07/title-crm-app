import { describe, expect, it } from 'vitest'
import { emailSchema, newPasswordSchema, strengthOf, tokenFromHash } from '@/features/auth/sign-in/linkFlow'

describe('tokenFromHash', () => {
  it('reads the token after the hash and trims it', () => {
    expect(tokenFromHash('#abc_DEF-123')).toBe('abc_DEF-123')
    expect(tokenFromHash('')).toBe('')
  })
  it('reads a malformed escape as no token instead of throwing', () => {
    expect(tokenFromHash('#abc%E0%A4%A')).toBe('')
    expect(tokenFromHash('#a%20b')).toBe('a b')
  })
})

describe('strengthOf', () => {
  it('counts the characters still missing under twelve', () => {
    expect(strengthOf('short').level).toBe(0)
    expect(strengthOf('short').label).toContain('7 more characters')
    expect(strengthOf('12345678901').label).toContain('1 more character ')
  })
  it('rates a run of unrelated words strong and a repeated pattern weak', () => {
    expect(strengthOf('Keystone harbor lantern 26').level).toBe(3)
    expect(strengthOf('aaaaaaaaaaaa').level).toBe(1)
  })
})

describe('newPasswordSchema', () => {
  it('needs twelve characters and a matching confirmation', () => {
    expect(newPasswordSchema.safeParse({ password: 'short', confirm: 'short' }).success).toBe(false)
    expect(newPasswordSchema.safeParse({ password: 'twelve chars!', confirm: 'twelve chars?' }).success).toBe(false)
    expect(newPasswordSchema.safeParse({ password: 'twelve chars!', confirm: 'twelve chars!' }).success).toBe(true)
  })
})

describe('emailSchema', () => {
  it('rejects a blank or malformed address', () => {
    expect(emailSchema.safeParse({ email: '  ' }).success).toBe(false)
    expect(emailSchema.safeParse({ email: 'a@b.co' }).success).toBe(true)
  })
})
