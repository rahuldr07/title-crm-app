import { describe, expect, it } from 'vitest'
import { currentDepts, saveDept } from '@/domain/company/departments'
import type { Actor } from '@/domain/auth/permissions'
import { must } from './must'

const OWNER: Actor = { id: 'hw', r: 'admin' }

describe('a department changes only what the placement engine runs', () => {
  it('adds a new department as an on-demand branch', () => {
    expect(saveDept(OWNER, { n: 'Recording', desc: 'Record the deed', auto: false, pair: null, qc: false })).toBeNull()
    expect(currentDepts().find((d) => d.n === 'Recording')?.auto).toBe(false)
  })

  it('refuses a new pipeline stage or QC pairing, naming why', () => {
    expect(saveDept(OWNER, { n: 'Recording', desc: '', auto: true, pair: null, qc: false })).toMatch(/pipeline/)
    expect(saveDept(OWNER, { n: 'Recording QC', desc: '', auto: false, pair: 'Search', qc: true })).toMatch(/checks/)
  })

  it('keeps a built-in stage in its place while its name and description change', () => {
    const search = must(currentDepts().find((d) => d.n === 'Search'), 'Search')
    expect(saveDept(OWNER, { ...search, auto: false }, search.id)).toMatch(/pipeline/)
    expect(saveDept(OWNER, { ...search, n: 'Abstract search', desc: 'Search the title' }, search.id)).toBeNull()
  })
})
