import { describe, expect, it } from 'vitest'
import { PRODUCTS } from '@/data/catalog'
import { setupSteps } from '@/domain/company/setup'
import { companyStore } from '@/domain/company/companyStore'
import { must } from './must'

const step = (key: string) => must(setupSteps(PRODUCTS).find((s) => s.key === key), key)

describe('the company setup checklist reads the settings it links to', () => {
  it('flags the products promised faster than they take, and clears once each has a rule', () => {
    expect(step('sla').done).toBe(false)
    const missing = step('sla').detail.split(' take')[0]?.split(', ') ?? []
    companyStore.update((c) => ({ ...c, sla: [...missing.map((pr) => ({ cl: 'MGR', pr, h: 72 })), ...c.sla] }))
    expect(step('sla').done).toBe(true)
  })

  it('flags a pipeline department with nobody available', () => {
    expect(step('depts').done).toBe(true)
    companyStore.update((c) => ({ ...c, staff: c.staff.map((s) => (s.dep.includes('RTS') ? { ...s, dep: s.dep.filter((d) => d !== 'RTS') } : s)) }))
    expect(step('depts').done).toBe(false)
    expect(step('depts').detail).toContain('RTS')
  })

  it('names the company once it has a name and a state', () => {
    companyStore.update((c) => ({ ...c, profile: { ...c.profile, name: '' } }))
    expect(step('profile').done).toBe(false)
  })
})
