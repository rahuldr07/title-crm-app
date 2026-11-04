import { describe, expect, it } from 'vitest'
import { deptFrom, deptNames, isoDay, permFrom, personFrom, phoneIssue, phoneOut, roleFrom, statusText, usDay } from '@/domain/people/staff.map'
import { PAY_FIELDS, hide, maskFor, onFile } from '@/domain/people/pay'
import { importProblems, importSummary, mayCommit } from '@/domain/people/importReport'
import { leaveProblem, movesFor } from '@/domain/people/lifecycle'
import { currentStaffBook, staffRefusalOf, NO_STAFF_CAPS } from '@/domain/people/staffBook'
import { needsStepUp, stepUpFault, stepUpProblem } from '@/domain/people/stepUp'
import { AppError } from '@/shared/lib/errors'
import { departmentsToSend, serverStaffSchema, staffBodyFrom } from '@/shared/editors/serverStaffSchema'
import type { WireDepartment, WireStaff } from '@/domain/people/staff.api'

const dept = (over: Partial<WireDepartment> = {}): WireDepartment => ({
  id: 'd1',
  code: 'search',
  name: 'Search',
  short_code: 'S',
  pipeline_position: 1,
  qc_of_department_id: null,
  is_auto_assigned: true,
  is_builtin: true,
  description: null,
  people: 2,
  ...over,
})

const staff = (over: Partial<WireStaff> = {}): WireStaff => ({
  id: 's1',
  full_name: 'Meera Nair',
  work_email: 'meera@harbor.test',
  employee_code: 'E-1',
  employment_status: 'active',
  origin: 'added',
  account_id: null,
  account_status: null,
  role_id: null,
  department_ids: ['d1', 'gone'],
  phone_e164: '+919876543210',
  personal_email: null,
  address_note: null,
  emergency_contact_name: null,
  emergency_contact_relation: null,
  emergency_contact_phone_e164: null,
  born_on: '1994-02-03',
  joined_on: '2024-11-05',
  left_on: null,
  leaving_reason_note: null,
  daily_target_count: 12,
  cleanup_requested_at: null,
  cleanup_done_at: null,
  created_at: '2026-01-01T00:00:00Z',
  ...over,
})

describe('days', () => {
  it('reads the server day as the screens write it and back', () => {
    expect(usDay('2024-11-05')).toBe('11/05/2024')
    expect(usDay(null)).toBe('')
    expect(isoDay('11/5/2024')).toBe('2024-11-05')
    expect(isoDay('nonsense')).toBe('')
  })
})

describe('personFrom', () => {
  const names = deptNames([dept()])
  it('maps names, departments and the server facts', () => {
    const p = personFrom(staff(), names, 'role-staff')
    expect(p).toMatchObject({ id: 's1', n: 'Meera Nair', e: 'meera@harbor.test', cap: 12, doj: '11/05/2024', dob: '02/03/1994', r: 'role-staff', active: true, mob: '+919876543210' })
    expect(p.dep).toEqual(['Search'])
    expect(p.srv).toMatchObject({ status: 'active', code: 'E-1', joined: '2024-11-05' })
  })
  it('keeps the role the server gives and marks people who left as inactive', () => {
    const p = personFrom(staff({ role_id: 'r9', employment_status: 'left', left_on: '2026-01-01' }), names, 'x')
    expect(p.r).toBe('r9')
    expect(p.active).toBe(false)
    expect(statusText(p)).toBe('Left')
    expect(statusText(personFrom(staff({ employment_status: 'on_notice' }), names, 'x'))).toBe('On notice')
  })
  it('keeps personal fields the server sent only for someone who may hold them', () => {
    const full = staff({ personal_email: 'meera@home.test', address_note: '12 Lake Rd', emergency_contact_name: 'Asha', emergency_contact_relation: 'Sister', emergency_contact_phone_e164: '+919800000000' })
    const own = personFrom(full, names, 'x', true)
    expect([own.mob, own.addr, own.dob, own.emg.n, own.srv?.personalEmail, own.srv?.born]).toEqual(['+919876543210', '12 Lake Rd', '02/03/1994', 'Asha', 'meera@home.test', '1994-02-03'])
    const other = personFrom(full, names, 'x', false)
    expect([other.mob, other.addr, other.dob, other.emg, other.srv?.personalEmail, other.srv?.born]).toEqual(['', '', '', { n: '', rel: '', mob: '' }, null, null])
    expect(other).toMatchObject({ n: 'Meera Nair', e: 'meera@harbor.test', doj: '11/05/2024' })
  })
  it('shows nothing for fields the server returns as null', () => {
    const redacted = personFrom(staff({ phone_e164: null, born_on: null, personal_email: null, address_note: null }), names, 'x')
    expect([redacted.mob, redacted.dob, redacted.addr, redacted.srv?.personalEmail]).toEqual(['', '', '', null])
  })
  it('never carries a sealed pay number onto the person', () => {
    const p = personFrom(staff(), names, 'x')
    expect([p.pan, p.aadhaar, p.uan, p.esicNo, p.bank.acct, p.bank.ifsc]).toEqual(['', '', '', '', '', ''])
  })
})

describe('departments, roles and permissions', () => {
  it('maps a QC pairing to the name of the stage it checks', () => {
    const list = [dept(), dept({ id: 'd2', code: 'search_qc', name: 'Search QC', qc_of_department_id: 'd1', pipeline_position: 2 })]
    const names = deptNames(list)
    expect(deptFrom(list[1] as WireDepartment, names)).toMatchObject({ n: 'Search QC', pair: 'Search', qc: true, auto: true, builtin: true })
    expect(deptFrom(list[0] as WireDepartment, names)).toMatchObject({ pair: null, qc: false })
  })
  it('maps roles and capabilities', () => {
    expect(roleFrom({ id: 'r', key: 'admin', name: 'Company admin', description: null, built_in: true, members: 1, capabilities: ['a'] })).toEqual({ id: 'r', n: 'Company admin', desc: '', lock: true, p: ['a'] })
    expect(permFrom({ key: 'people.view', description: 'See people', default_roles: [], needs_passkey: false })).toEqual({ k: 'people.view', n: 'See people', sys: true })
  })
})

describe('phone and masks', () => {
  it('accepts only an international number', () => {
    expect(phoneIssue('')).toBeNull()
    expect(phoneIssue('+91 98765 43210')).toBeNull()
    expect(phoneIssue('98765 43210')).not.toBeNull()
    expect(phoneOut('+91 98765-43210')).toBe('+919876543210')
    expect(phoneOut('')).toBeNull()
  })
})

describe('pay', () => {
  it('lists the sealed fields and tells which are on file', () => {
    expect(PAY_FIELDS.map((f) => f.field)).toEqual(['pan', 'uan', 'esic_number', 'aadhaar', 'bank_account'])
    expect(onFile({ has: { pan: true, uan: false } }, 'pan')).toBe(true)
    expect(onFile({ has: { pan: true } }, 'uan')).toBe(false)
  })
  it('masks by field and forgets a shown value on hide', () => {
    expect(maskFor('aadhaar')).toContain('XXXX')
    expect(maskFor('pan')).toBe('••••••••')
    expect(hide({ pan: 'ABCDE1234F', uan: '1' }, 'pan')).toEqual({ uan: '1' })
  })
})

describe('step-up', () => {
  it('recognises the refusal that asks for it, and only that', () => {
    expect(needsStepUp(new AppError('unauthorized', 'x', 401, { code: 'auth.step_up_required' }))).toBe(true)
    expect(needsStepUp(new AppError('unauthorized', 'x', 401, { code: 'auth.session_idle' }))).toBe(false)
    expect(needsStepUp(new Error('x'))).toBe(false)
  })
  it('checks what was typed before sending it', () => {
    expect(stepUpProblem('password', ' ')).toMatch(/password/i)
    expect(stepUpProblem('code', '12')).toMatch(/six digits/)
    expect(stepUpProblem('code', '123456')).toBeNull()
    expect(stepUpProblem('recovery', 'abc-def')).toBeNull()
  })
  it('explains a second-factor account and a wrong secret', () => {
    expect(stepUpFault(new AppError('forbidden', 'x', 403, { code: 'auth.second_factor_needed' }))).toMatch(/authenticator/)
    expect(stepUpFault(new AppError('validation', 'x', 422))).toMatch(/did not match/)
  })
})

describe('lifecycle', () => {
  it('offers the moves each state allows', () => {
    const p = personFrom(staff(), new Map(), 'r')
    expect(movesFor(p)).toEqual({ invite: true, role: false, notice: true, leave: true, reactivate: false })
    const invited = personFrom(staff({ account_id: 'a' }), new Map(), 'r')
    expect(movesFor(invited)).toMatchObject({ invite: false, role: true })
    const notice = personFrom(staff({ employment_status: 'on_notice' }), new Map(), 'r')
    expect(movesFor(notice)).toMatchObject({ notice: false, leave: true, reactivate: true })
    const gone = personFrom(staff({ employment_status: 'left' }), new Map(), 'r')
    expect(movesFor(gone)).toEqual({ invite: false, role: false, notice: false, leave: false, reactivate: true })
  })
  it('refuses a leaving day before joining', () => {
    expect(leaveProblem('', '2024-01-01')).not.toBeNull()
    expect(leaveProblem('2023-12-31', '2024-01-01')).toMatch(/before they joined/)
    expect(leaveProblem('2024-02-01', '2024-01-01')).toBeNull()
  })
})

describe('import report', () => {
  const report = (over = {}) => ({ dry_run: true, created: 0, errors: 1, header_errors: [], rows: [{ line: 2, ok: true, errors: [] }, { line: 3, ok: false, errors: ['bad email'] }], ...over })
  it('summarises a dry run and lists the rows to fix', () => {
    expect(importSummary(report())).toMatch(/1 of 2 rows are ready/)
    expect(importProblems(report())).toEqual([{ line: 3, text: 'bad email' }])
    expect(importSummary(report({ errors: 0, rows: [{ line: 2, ok: true, errors: [] }] }))).toBe('1 rows are ready to add.')
    expect(importSummary(report({ dry_run: false, created: 3, errors: 0 }))).toBe('3 added.')
    expect(importSummary(report({ header_errors: ['missing email'] }))).toMatch(/header/)
  })
  it('allows the commit only after a clean check', () => {
    expect(mayCommit(null)).toBe(false)
    expect(mayCommit(report())).toBe(false)
    expect(mayCommit(report({ errors: 0, rows: [{ line: 2, ok: true, errors: [] }] }))).toBe(true)
    expect(mayCommit(report({ errors: 0, rows: [] }))).toBe(false)
  })
})

describe('staffRefusalOf', () => {
  const book = { server: true, caps: { ...NO_STAFF_CAPS, manageStaff: true }, unread: [] as never[] }
  it('names the missing capability', () => {
    expect(staffRefusalOf({ ...book, caps: NO_STAFF_CAPS }, 'manageStaff', 'Adding staff')).toMatch(/manage staff records/)
    expect(staffRefusalOf(book, 'manageStaff', 'Adding staff')).toBeNull()
  })
  it('turns writes off while a slice they depend on is unread', () => {
    expect(staffRefusalOf({ ...book, unread: ['departments'] }, 'manageStaff', 'Adding staff')).toMatch(/could not be read/)
    expect(staffRefusalOf({ ...book, unread: ['roles'] }, 'manageStaff', 'Adding staff')).toBeNull()
  })
  it('starts off the server', () => {
    expect(currentStaffBook().server).toBe(false)
  })
})

describe('serverStaffSchema', () => {
  const values = { name: ' Meera Nair ', mail: 'meera@harbor.test', code: '', mob: '+919876543210', personal: '', addr: '', emgN: '', emgRel: '', emgMob: '', doj: '11/05/2024', dob: '', cap: '12', dep: ['Search'] }
  it('turns the form into the server body', () => {
    const parsed = serverStaffSchema.safeParse(values)
    expect(parsed.success).toBe(true)
    if (!parsed.success) return
    expect(staffBodyFrom(parsed.data, ['d1'])).toMatchObject({ full_name: 'Meera Nair', work_email: 'meera@harbor.test', employee_code: null, phone_e164: '+919876543210', joined_on: '2024-11-05', born_on: null, daily_target_count: 12, department_ids: ['d1'] })
  })
  it('leaves departments out of the body unless they were read and changed', () => {
    const parsed = serverStaffSchema.safeParse(values)
    if (!parsed.success) throw new Error('values should parse')
    const ids = (names: readonly string[]) => names.map((n) => `id-${n}`)
    expect('department_ids' in staffBodyFrom(parsed.data, departmentsToSend(false, ['Search'], [], ids))).toBe(false)
    expect('department_ids' in staffBodyFrom(parsed.data, departmentsToSend(true, ['Search'], ['Search'], ids))).toBe(false)
    expect('department_ids' in staffBodyFrom(parsed.data, departmentsToSend(true, ['Search', 'Typing'], ['Typing', 'Search'], ids))).toBe(false)
    expect(staffBodyFrom(parsed.data, departmentsToSend(true, ['Search'], ['Search', 'Typing'], ids)).department_ids).toEqual(['id-Search', 'id-Typing'])
    expect(staffBodyFrom(parsed.data, departmentsToSend(true, ['Search'], [], ids)).department_ids).toEqual([])
  })
  it('refuses a missing name, a bad joining date and a bad number', () => {
    const bad = serverStaffSchema.safeParse({ ...values, name: ' ', doj: 'soon', mob: '12345', cap: '300' })
    expect(bad.success).toBe(false)
    expect(bad.error?.issues.map((i) => i.path[0]).sort()).toEqual(['cap', 'doj', 'mob', 'name'])
  })
})
