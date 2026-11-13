import { describe, expect, it } from 'vitest'
import { narrowPool } from '@/domain/assignment/narrow'
import { currentRules, saveRule } from '@/domain/assignment/rules'
import { currentStaff } from '@/domain/people/roster'

const ADMIN = { id: 'hw', r: 'admin', n: 'Harry Whitfield' }
const order = { pr: '40Y', st: 'AK', cl: 'MGR', co: 'Palmer' }
const ids = (stage: string, o = order) => narrowPool(o, stage, { target: false }).pool.map((p) => p.id)

describe('the simple assignment rules', () => {
  it('lists the rules in the order the engine checks them', () => {
    expect(currentRules().map((r) => r.id)).toEqual(['r1', 'r5', 'r7', 'r2', 'r3', 'r4', 'r8'])
  })
  it('gives every person one department', () => {
    expect(currentStaff().filter((s) => s.dep.length > 1)).toEqual([])
  })
  it('limits Search to searchers who have the product, whatever the state or county', () => {
    const search = ids('Search')
    expect(search.length).toBeGreaterThan(0)
    expect(search).not.toContain('ap')
    expect(ids('Search', { ...order, pr: 'COS' })).toContain('ap')
  })
  it('does not limit Search QC by product', () => {
    expect(ids('Search QC').length).toBeGreaterThan(0)
    expect(ids('Search QC')).toEqual(ids('Search QC', { ...order, pr: 'COS' }))
  })
  it('applies a custom rule that leaves people out', () => {
    const before = ids('RTS')
    const out = before[0] ?? ''
    expect(saveRule(ADMIN, { n: 'Not on MGR', k: 'block', on: true, cond: { client: 'MGR', stage: 'RTS' }, pool: [out] }, null)).toBeNull()
    expect(ids('RTS')).toEqual(before.filter((id) => id !== out))
    expect(ids('RTS', { ...order, cl: 'CSS' })).toEqual(before)
  })
  it('refuses a custom rule with nobody ticked', () => {
    expect(saveRule(ADMIN, { n: 'Empty', k: 'block', on: true, cond: { stage: 'RTS' }, pool: [] }, null)).toMatch(/Nobody is ticked/)
  })
})

describe('one department per person', () => {
  it('refuses a staff record with two departments', async () => {
    const { saveStaff } = await import('@/domain/people/roster')
    const asha = currentStaff().find((s) => s.id === 'ap')
    expect(asha).toBeDefined()
    if (!asha) return
    expect(saveStaff(ADMIN, { ...asha, dep: ['Search', 'Typing'] }, 'ap').refused).toMatch(/one department/)
    expect(saveStaff(ADMIN, { ...asha, dep: ['Typing'] }, 'ap').refused).toBeNull()
  })
})
