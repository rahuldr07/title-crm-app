import { describe, expect, it } from 'vitest'
import { countRefusal, recordCount, setConfig } from '@/features/hrms/petty-cash/pettyStore'
import { COUNTS, PETTYCFG } from '@/data/hrms'
import type { Actor } from '@/domain/auth/permissions'

const HARRY: Actor = { id: 'hw', r: 'admin' }
const ASHOK: Actor = { id: 'sk', r: 'lead' }
const count = { d: new Date(2026, 7, 3), by: 'Harry Whitfield', counted: 25650, note: '' }

describe('counting the petty-cash box', () => {
  it('is never done by the person who holds it', () => {
    expect(setConfig(HARRY, 'custodian', 'Harry Whitfield')).toBeNull()
    expect(countRefusal(HARRY)).toBe('Harry Whitfield holds the box, so someone else has to count it. A count by the custodian is not a check.')
    expect(recordCount(HARRY, count)).toBe(countRefusal(HARRY))
  })

  it('is open in the seed company to the admin who keeps the book, because someone else holds the box', () => {
    expect(PETTYCFG.custodian).not.toBe('Harry Whitfield')
    expect(countRefusal(HARRY)).toBeNull()
    expect(recordCount(HARRY, count)).toBeNull()
  })

  it('still needs the book’s permission, whoever holds the box', () => {
    expect(recordCount(ASHOK, { ...count, by: 'Ashok S' })).toMatch(/needs permission/)
  })

  it('was never counted by its custodian in the seed either', () => {
    expect(COUNTS.length).toBeGreaterThan(0)
    expect(COUNTS.every((c) => c.by !== PETTYCFG.custodian)).toBe(true)
  })
})
