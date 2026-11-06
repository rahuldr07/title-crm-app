import { describe, expect, it } from 'vitest'
import { countRefusal, recordCount, setConfig } from '@/features/hrms/petty-cash/pettyStore'
import type { Actor } from '@/domain/auth/permissions'

const HARRY: Actor = { id: 'hw', r: 'admin' }
const count = { d: new Date(2026, 7, 3), by: 'Harry Whitfield', counted: 25650, note: '' }

describe('counting the petty-cash box', () => {
  it('is never done by the person who holds it', () => {
    expect(countRefusal(HARRY)).toBe('Harry Whitfield holds the box, so someone else has to count it. A count by the custodian is not a check.')
    expect(recordCount(HARRY, count)).toBe(countRefusal(HARRY))
  })

  it('is open to anyone else who keeps the book', () => {
    expect(setConfig(HARRY, 'custodian', 'Gowthami K')).toBeNull()
    expect(countRefusal(HARRY)).toBeNull()
    expect(recordCount(HARRY, count)).toBeNull()
  })
})
