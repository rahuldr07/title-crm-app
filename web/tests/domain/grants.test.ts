import { describe, expect, it } from 'vitest'
import { OWNER_GRANTS, TEMPLATES, beyondHeld, expandRow, rowOf, seedCaps, sentences } from '@/domain/auth/grants'

const template = (n: string) => {
  const t = TEMPLATES.find((x) => x.n === n)
  if (!t) throw new Error(`No template ${n}`)
  return t
}

describe('an area row grants its level at its scope', () => {
  it('stacks the levels and leaves out a permission whose scopes are all wider than the row', () => {
    const g = expandRow('orders', 'manage', 'department')
    expect(g['orders.view']).toBe('department')
    expect(g['orders.move']).toBe('department')
    expect(g['orders.cancel']).toBe('department')
    expect(g['orders.create']).toBeUndefined()
    expect(g['orders.fees']).toBeUndefined()
  })

  it('clips a permission to the widest scope it allows under the row', () => {
    expect(expandRow('petty_cash', 'view', 'department')['petty.view']).toBe('own')
  })

  it('reads a row back, and marks it custom when the grants differ from any level', () => {
    const g = expandRow('leave', 'work', 'company')
    expect(rowOf(g, 'leave')).toEqual({ lv: 'work', sc: 'company', custom: false })
    expect(rowOf({ ...g, 'leave.view': 'department' }, 'leave').custom).toBe(true)
    expect(rowOf({}, 'leave')).toEqual({ lv: 'none', sc: 'company', custom: false })
  })
})

describe('the templates compile to what the demo enforces', () => {
  it('a processor works their own orders and rates stages', () => {
    expect(seedCaps(template('Processor').g).sort()).toEqual(['own', 'qc'])
  })

  it('a team lead sees every order and gives the work out, without money', () => {
    expect(seedCaps(template('Team lead').g).sort()).toEqual(['all', 'assign', 'own', 'qc'])
  })

  it('the owner holds every capability the demo checks', () => {
    expect(seedCaps(OWNER_GRANTS).sort()).toEqual(['all', 'assign', 'config', 'export', 'own', 'people', 'pricing', 'qc'])
  })

  it('admin holds no money', () => {
    expect(seedCaps(template('Admin').g)).not.toContain('pricing')
  })

  it('an HR approver made from HR without payroll does not see pay', () => {
    const hr = template('HR').g
    const approver = Object.fromEntries(Object.entries(hr).filter(([k]) => !/^(pay|loans)/.test(k)))
    expect(seedCaps(approver)).not.toContain('pricing')
    expect(seedCaps(hr)).toContain('pricing')
  })
})

describe('you cannot give what you do not hold', () => {
  it('names a permission the editor lacks, or a wider scope than theirs', () => {
    const lead = template('Team lead').g
    expect(beyondHeld(lead, {}, { 'leave.approve': 'department' })).toBeNull()
    expect(beyondHeld(lead, {}, { 'leave.approve': 'company' })).toBe('leave.approve')
    expect(beyondHeld(lead, {}, { 'pay.view': 'company' })).toBe('pay.view')
    expect(beyondHeld(lead, { 'pay.view': 'company' }, {})).toBe('pay.view')
    expect(beyondHeld(OWNER_GRANTS, {}, OWNER_GRANTS)).toBeNull()
  })
})

describe('the role reads as sentences', () => {
  it('says each thing with its scope', () => {
    const out = sentences(expandRow('leave', 'work', 'company'))
    expect(out).toContain('Decide leave (company)')
  })
})
