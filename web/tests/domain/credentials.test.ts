import { describe, expect, it } from 'vitest'
import { checkCredentials } from '@/domain/auth/credentials'

const demo = { passwordChecked: false }

describe('the demo sign-in', () => {
  it('signs a roster address in as that person', () => {
    const r = checkCredentials('uma.sankar@keystoneabstract.com', 'x', demo)
    expect(r.ok && r.person.e).toBe('uma.sankar@keystoneabstract.com')
  })
  it('refuses an address nobody on the roster uses, rather than picking someone', () => {
    const r = checkCredentials('nobody@example.com', 'x', demo)
    expect(r).toEqual({ ok: false, error: expect.stringMatching(/not on the roster/i) })
  })
})
