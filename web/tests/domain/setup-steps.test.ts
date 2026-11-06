import { describe, expect, it } from 'vitest'
import { PRODUCTS } from '@/data/catalog'
import { setupSteps } from '@/domain/company/setup'
import { companyStore } from '@/domain/company/companyStore'
import { alerts } from '@/domain/alerts/alerts'
import { saveRole } from '@/domain/auth/roles'
import type { Actor } from '@/domain/auth/permissions'
import { must } from './must'

const step = (key: string) => must(setupSteps(PRODUCTS).find((s) => s.key === key), key)
const OWNER: Actor = { id: 'hw', r: 'admin' }

describe('the company setup checklist reads the settings it links to', () => {
  it('flags the products promised faster than they take, and clears once each has a rule', () => {
    expect(step('sla').done).toBe(false)
    const missing = step('sla').detail.split(' take')[0]?.split(', ') ?? []
    companyStore.update((c) => ({ ...c, sla: [...missing.map((pr) => ({ cl: 'MGR', pr, h: 72 })), ...c.sla] }))
    expect(step('sla').done).toBe(true)
  })

  it('flags a pipeline department with nobody available', () => {
    companyStore.update((c) => ({ ...c, staff: c.staff.map((s) => (s.dep.includes('RTS') ? { ...s, dep: s.dep.filter((d) => d !== 'RTS') } : s)) }))
    expect(step('depts').done).toBe(false)
    expect(step('depts').detail).toContain('RTS')
  })

  it('agrees with the bell about an on-demand department with nobody available', () => {
    const bell = alerts(OWNER).find((a) => a.k === 'thin-depts')
    expect(bell?.t).toContain('Doc Req')
    expect(step('depts').done).toBe(false)
    expect(step('depts').detail).toContain('Doc Req')
    companyStore.update((c) => ({ ...c, staff: c.staff.map((s) => (s.id === 'us' ? { ...s, dep: [...s.dep, 'Doc Req'] } : s)) }))
    expect(alerts(OWNER).some((a) => a.k === 'thin-depts')).toBe(false)
    expect(step('depts').done).toBe(true)
  })

  it('names the company once it has a name and a state', () => {
    companyStore.update((c) => ({ ...c, profile: { ...c.profile, name: '' } }))
    expect(step('profile').done).toBe(false)
  })

  it('flags two statuses that read the same, rather than ticking the workflow blindly', () => {
    expect(step('workflow').done).toBe(true)
    companyStore.update((c) => ({ ...c, statuses: c.statuses.map(([k, [n, col]]) => [k, [k === 'hold' ? 'Fee Approval' : n, col]] as typeof c.statuses[number]) }))
    expect(step('workflow').done).toBe(false)
    expect(step('workflow').detail).toContain('Fee Approval')
  })

  it('flags a role that nobody holds', () => {
    expect(step('roles').done).toBe(true)
    expect(saveRole(OWNER, { n: 'Auditor', desc: '', p: ['own'] }).refused).toBeNull()
    expect(step('roles').done).toBe(false)
    expect(step('roles').detail).toContain('Auditor')
  })

  it('flags pay settings that cannot run payroll', () => {
    expect(step('payroll').done).toBe(true)
    companyStore.update((c) => ({ ...c, pay: { ...c.pay, bankAcct: '' } }))
    expect(step('payroll').done).toBe(false)
    expect(step('payroll').detail).toContain('salary bank account')
  })

  it('flags someone on a shift that does not exist', () => {
    expect(step('attendance').done).toBe(true)
    companyStore.update((c) => ({ ...c, staff: c.staff.map((s) => (s.id === 'us' ? { ...s, shift: 'night' } : s)) }))
    expect(step('attendance').done).toBe(false)
    expect(step('attendance').detail).toContain('Uma Sankar')
  })

  it('leaves out integrations, which nothing on this build can connect', () => {
    expect(setupSteps(PRODUCTS).some((s) => s.key === 'integrations')).toBe(false)
  })
})
