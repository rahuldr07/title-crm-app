import { describe, expect, it } from 'vitest'
import { accountName } from '@/domain/people/accountName'

const staff = [
  { n: 'Meera Nair', srv: { accountId: 'acc-1' } },
  { n: 'Dev Rao', srv: { accountId: 'acc-2' } },
  { n: 'No Login', srv: { accountId: null } },
] as Parameters<typeof accountName>[1]

const me = { accountId: 'acc-9', name: 'Owner' }

describe('naming an account', () => {
  it('finds a person by their account id, not their staff id', () => {
    expect(accountName('acc-1', staff, me)).toBe('Meera Nair')
    expect(accountName('acc-2', staff, me)).toBe('Dev Rao')
  })

  it('uses the signed-in account name for the viewer', () => {
    expect(accountName('acc-9', staff, me)).toBe('Owner')
  })

  it('falls back only when no staff member has that account', () => {
    expect(accountName('acc-404', staff, me)).toBe('A teammate')
    expect(accountName('acc-404', staff, me, 'a teammate')).toBe('a teammate')
    expect(accountName(null, staff, me)).toBe('A teammate')
  })
})
