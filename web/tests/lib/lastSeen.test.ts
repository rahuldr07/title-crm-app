import { describe, expect, it } from 'vitest'
import { parseLastSeen } from '@/domain/auth/lastSeen'
import { noService } from '@/features/auth/sign-in/signInFlow'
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
})
