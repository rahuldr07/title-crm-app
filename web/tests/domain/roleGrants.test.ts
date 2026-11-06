import { describe, expect, it } from 'vitest'
import { saveRole, setJobRole, setSecondRole } from '@/domain/auth/roles'
import { TEMPLATES, expandRow, setRow } from '@/domain/auth/grants'
import { can, effectiveAccess, roleOf, type Actor } from '@/domain/auth/permissions'
import { personById } from '@/domain/people/roster'
import { setClock } from './clock'
import { must } from './must'

const OWNER: Actor = { id: 'hw', r: 'admin' }
const LEAD: Actor = { id: 'sk', r: 'lead' }
const tpl = (key: string) => must(TEMPLATES.find((t) => t.key === key), key).g

const approver = () => {
  const g = setRow(setRow(tpl('hr'), 'payroll', 'none', 'company'), 'loans', 'none', 'company')
  const made = saveRole(OWNER, { n: 'HR approver', desc: 'Approves leave', p: [], g })
  return must(made.id, 'the approver role')
}

describe('a role edited by area', () => {
  it('compiles to the capabilities the screens check, so a holder changes at once', () => {
    const id = approver()
    expect(roleOf(id).p).toEqual(['people'])
    expect(roleOf(id).g?.['leave.approve']).toBe('company')
    expect(roleOf(id).g?.['pay.view']).toBeUndefined()
  })

  it('keeps the owner holding everything, whatever is sent', () => {
    saveRole(OWNER, { ...roleOf('admin'), g: {} }, 'admin')
    expect(can({ id: 'hw', r: 'admin' }, 'pay.view')).toBe(true)
    expect(roleOf('admin').p).toContain('pricing')
  })

  it('refuses a grant wider than the editor holds, naming it in words', () => {
    const out = saveRole(OWNER, { n: 'Clerk', desc: '', p: [], g: expandRow('people', 'settings', 'company') })
    const clerk = { id: 'us', r: must(out.id, 'clerk') }
    const refused = saveRole(clerk, { n: 'Payer', desc: '', p: [], g: { ...expandRow('people', 'view', 'company'), 'pay.view': 'company' } })
    expect(refused.id).toBeNull()
    expect(refused.refused).toContain('See everyone\'s pay and payslips')
  })
})

describe('a second role', () => {
  it('adds its access until the end date, then drops it by itself', () => {
    const id = approver()
    const priya = { id: 'us', r: must(personById('us'), 'us').r }
    expect(can(priya, 'leave.approve')).toBe(false)
    expect(setSecondRole(OWNER, 'us', id, '2026-08-30')).toBeNull()
    expect(can(priya, 'leave.approve')).toBe(true)
    expect(can(priya, 'people')).toBe(true)
    const rows = effectiveAccess(priya)
    expect(rows.find((r) => r.k === 'leave.approve')?.from).toEqual([{ n: 'HR approver', until: '2026-08-30' }])
    setClock(() => new Date(2026, 8, 1, 9))
    expect(can(priya, 'leave.approve')).toBe(false)
  })

  it('refuses a second role beyond what the giver holds, the owner role and a past end date', () => {
    const id = approver()
    expect(setSecondRole(LEAD, 'us', id, null)).toBeTruthy()
    expect(setSecondRole(OWNER, 'us', 'admin', '2026-09-01')).toContain('Owner')
    expect(setSecondRole(OWNER, 'us', id, '2026-08-01')).toContain('already passed')
  })
})

describe('the job role', () => {
  it('changes what the person can do, and never leaves the company without an owner', () => {
    expect(setJobRole(OWNER, 'us', 'lead')).toBeNull()
    expect(can({ id: 'us', r: must(personById('us'), 'us').r }, 'assign')).toBe(true)
    expect(setJobRole(OWNER, 'hw', 'staff')).toContain('owner')
  })
})
