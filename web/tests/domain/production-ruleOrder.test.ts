import { describe, expect, it } from 'vitest'
import { currentRules, moveRule } from '@/domain/assignment/rules'

const ADMIN = { id: 'hw', r: 'admin', n: 'Harry Whitfield' }
const STAFF = { id: 'us', r: 'staff', n: 'Uma Sankar' }
const ids = () => currentRules().map((r) => r.id)

describe('reordering the assignment rules', () => {
  it('moves an unlocked rule up or down one place', () => {
    const before = ids()
    const at = before.indexOf('r6')
    expect(moveRule(ADMIN, 'r6', -1)).toBeNull()
    expect(ids().indexOf('r6')).toBe(at - 1)
    expect(moveRule(ADMIN, 'r6', 1)).toBeNull()
    expect(ids()).toEqual(before)
  })
  it('never moves a locked rule, nor a rule past one', () => {
    expect(moveRule(ADMIN, 'r1', 1)).toMatch(/locked/)
    expect(moveRule(ADMIN, 'r2', -1)).toMatch(/Department membership/)
  })
  it('needs the assign capability', () => {
    expect(moveRule(STAFF, 'r6', -1)).toMatch(/permission/)
  })
})
