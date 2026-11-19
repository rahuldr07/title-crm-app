import { describe, expect, it } from 'vitest'
import {
  adjustmentProblem,
  balanceDetail,
  dayMap,
  daysText,
  maskFrom,
  matches,
  unreadNames,
  mayCancel,
  monthGrid,
  offDays,
  plural,
  policyBody,
  policyInput,
  policyProblem,
  previewBody,
  previewNotes,
  previewReady,
  requestBody,
  requestProblem,
  spanText,
  stepMonth,
  typeBody,
  typeProblem,
  type RequestInput,
  type TypeInput,
} from '@/domain/leave/leave.map'
import { leaveRefusal, NO_LEAVE_CAPS } from '@/domain/leave/leaveBook'
import type { WirePreview, WireLeavePolicy, WireCalendar } from '@/domain/leave/leave.api'

const input = (over: Partial<RequestInput> = {}): RequestInput => ({ typeId: 't1', from: '2026-10-20', to: '2026-10-21', half: '', reason: 'Family wedding', cover: '', document: '', ...over })

const preview = (over: Partial<WirePreview> = {}): WirePreview => ({
  days: '2',
  counted_days: ['2026-10-20', '2026-10-21'],
  unpaid_days: '0',
  available: '5',
  remaining: '3',
  notice_days: 3,
  short_notice: false,
  too_long: false,
  needs_document: false,
  needs_cover_reason: false,
  blocked: false,
  cover: [],
  problems: [],
  allowed: true,
  ...over,
})

describe('a leave request', () => {
  it('needs a kind, both days in order, a matching half day and a reason', () => {
    expect(requestProblem(input())).toBeNull()
    expect(requestProblem(input({ typeId: '' }))).toMatch(/kind of leave/)
    expect(requestProblem(input({ to: '2026-10-19' }))).toMatch(/before the first/)
    expect(requestProblem(input({ half: 'first' }))).toMatch(/half day/)
    expect(requestProblem(input({ half: 'first', to: '2026-10-20' }))).toBeNull()
    expect(requestProblem(input({ reason: '  ' }))).toMatch(/Say why/)
  })

  it('sends only what was filled in', () => {
    expect(requestBody(input())).toEqual({ leave_type_id: 't1', starts_on: '2026-10-20', ends_on: '2026-10-21', reason: 'Family wedding' })
    expect(requestBody(input({ half: 'second', to: '2026-10-20', cover: ' two others cover ', document: ' DOC-1 ' }))).toMatchObject({ half_day: 'second', cover_reason: 'two others cover', document_ref: 'DOC-1' })
    expect(previewBody(input())).not.toHaveProperty('reason')
  })

  it('only previews once the dates make sense', () => {
    expect(previewReady(input())).toBe(true)
    expect(previewReady(input({ to: '2026-10-19' }))).toBe(false)
    expect(previewReady(input({ typeId: '' }))).toBe(false)
  })
})

describe('what the server says about a request', () => {
  it('says how many days would remain', () => {
    const notes = previewNotes(preview(), 'Casual leave')
    expect(notes).toEqual([{ kind: 'v', body: '3 days of casual leave would remain.' }])
  })

  it('warns about unpaid days beyond the balance', () => {
    const notes = previewNotes(preview({ unpaid_days: '1.5', remaining: '0', available: '0.5' }), 'Casual leave')
    expect(notes[0]?.kind).toBe('d')
    expect(notes[0]?.title).toBe('1.5 days beyond your balance')
  })

  it('names the department that would be short and what the policy does about it', () => {
    const notes = previewNotes(
      preview({ cover: [{ department_id: 'd', department_name: 'Search', team: 3, off: '2', left: '1', minimum: 2, mode: 'ask_reason', short: true, others: [] }] }),
      'Casual leave',
    )
    const short = notes.find((n) => n.title?.includes('Search'))
    expect(short?.title).toBe('Search would be down to 1 of 3')
    expect(short?.body).toContain('at least 2')
    expect(short?.body).toContain('must say why')
  })

  it('says nobody is working when cover is empty and shows server problems first', () => {
    const notes = previewNotes(
      preview({ problems: [{ code: 'leave.dates', detail: 'Those dates are all weekly offs.' }], cover: [{ department_id: 'd', department_name: 'RTS', team: 1, off: '1', left: '0', minimum: 1, mode: 'block', short: true, others: [] }] }),
      'Casual leave',
    )
    expect(notes[0]).toEqual({ kind: 'd', body: 'Those dates are all weekly offs.' })
    expect(notes.at(-1)?.title).toBe('RTS would have nobody working')
  })

  it('asks for a document and notes short notice', () => {
    const notes = previewNotes(preview({ needs_document: true, short_notice: true }), 'Sick leave')
    expect(notes.map((n) => n.title)).toEqual([undefined, 'Short notice, against 3 days normally expected', 'A document is needed'])
  })
})

describe('request lists', () => {
  it('filters and words spans', () => {
    expect(matches('all', { status: 'cancelled' })).toBe(true)
    expect(matches('waiting', { status: 'approved' })).toBe(false)
    expect(spanText({ starts_on: '2026-10-20', ends_on: '2026-10-20', half_day: null })).toBe('10/20/2026')
    expect(spanText({ starts_on: '2026-10-20', ends_on: '2026-10-22', half_day: null })).toBe('10/20/2026 – 10/22/2026')
    expect(spanText({ starts_on: '2026-10-20', ends_on: '2026-10-20', half_day: 'first' })).toContain('first half')
  })

  it('trims trailing zeros from days and pluralises', () => {
    expect(daysText('2.00')).toBe('2')
    expect(daysText('0.50')).toBe('0.5')
    expect(plural('1.00', 'day')).toBe('1 day')
    expect(plural('1.50', 'day')).toBe('1.5 days')
  })

  it('knows a started leave from one that can still be cancelled quietly', () => {
    expect(mayCancel({ can_cancel: true, status: 'approved', starts_on: '2026-10-10' }, '2026-10-14').started).toBe(true)
    expect(mayCancel({ can_cancel: true, status: 'waiting', starts_on: '2026-10-20' }, '2026-10-14').started).toBe(false)
  })

  it('details a balance', () => {
    expect(balanceDetail({ taken: '2.00', pending: '1.00', earned: '12.00', expired: '0.00', is_comp_off: false })).toBe('2 taken · 1 pending of 12 earned')
    expect(balanceDetail({ taken: '0.00', pending: '0.00', earned: '1.00', expired: '1.00', is_comp_off: true })).toBe('0 taken · 1 expired')
  })
})

describe('the calendar', () => {
  it('spreads an approved span across each of its days and ignores waiting ones', () => {
    const cal: WireCalendar = {
      holidays: [],
      entries: [
        { request_id: 'a', staff_member_id: 's', full_name: 'A', leave_type_id: 't', type_name: 'Casual', starts_on: '2026-10-30', ends_on: '2026-11-02', half_day: null, days: '4', status: 'approved' },
        { request_id: 'b', staff_member_id: 's', full_name: 'B', leave_type_id: 't', type_name: 'Casual', starts_on: '2026-10-30', ends_on: '2026-10-30', half_day: null, days: '1', status: 'waiting' },
      ],
    }
    const by = dayMap(cal)
    expect([...by.keys()]).toEqual(['2026-10-30', '2026-10-31', '2026-11-01', '2026-11-02'])
    expect(by.get('2026-10-30')).toHaveLength(1)
  })

  it('lays a month out in whole weeks starting on Sunday', () => {
    const g = monthGrid('2026-10-01')
    expect(g).toHaveLength(35)
    expect(g[0]).toBe('2026-09-27')
    expect(g.at(-1)).toBe('2026-10-31')
    expect(monthGrid('2026-02-01')).toHaveLength(28)
  })

  it('steps months across a year end', () => {
    expect(stepMonth('2026-12-01', 1)).toBe('2027-01-01')
    expect(stepMonth('2026-01-01', -1)).toBe('2025-12-01')
  })
})

describe('policy', () => {
  const wire: WireLeavePolicy = {
    version: 3,
    year_start_month: 4,
    notice_days: 3,
    longest_request_days: 10,
    allows_half_days: true,
    minimum_cover: 1,
    cover_mode: 'ask_reason',
    weekly_off_mask: 64,
    exclude_weekly_offs: true,
    exclude_holidays: true,
    backdate_days: 31,
    pattern_threshold: 3,
    pattern_window_days: 180,
    pattern_max_days: 2,
    comp_half_minutes: 240,
    comp_full_minutes: 480,
    days_per_month: '1.5',
  }

  it('round-trips through the form and keeps the version the server gave', () => {
    expect(policyBody(policyInput(wire), 3)).toEqual(wire)
  })

  it('reads the weekly off mask with Monday as the first bit', () => {
    expect(offDays(64)).toEqual(['Sun'])
    expect(offDays(96)).toEqual(['Sat', 'Sun'])
    expect(maskFrom([false, false, false, false, false, true, true])).toBe(96)
  })

  it('refuses a full compensatory day shorter than a half day and out of range numbers', () => {
    expect(policyProblem({ ...policyInput(wire), compFull: '100' })).toMatch(/at least as long/)
    expect(policyProblem({ ...policyInput(wire), yearStart: '13' })).toMatch(/1 to 12/)
    expect(policyProblem({ ...policyInput(wire), notice: '-1' })).toMatch(/Notice/)
    expect(policyProblem({ ...policyInput(wire), daysPerMonth: '1.25' })).toMatch(/steps of 0.5/)
    expect(policyProblem({ ...policyInput(wire), daysPerMonth: '31' })).toMatch(/steps of 0.5/)
    expect(policyProblem(policyInput(wire))).toBeNull()
  })
})

describe('a kind of leave', () => {
  const blank: TypeInput = { code: 'casual', name: 'Casual', description: '', paid: true, half: true, document: false, documentAfter: '0', perYear: '12', accrual: 'monthly', carry: '0', encashable: false, compOff: false, expires: '' }

  it('needs a quota that matches its accrual', () => {
    expect(typeProblem(blank, false)).toBeNull()
    expect(typeProblem({ ...blank, accrual: 'none' }, false)).toMatch(/needs an accrual/)
    expect(typeProblem({ ...blank, perYear: '0' }, false)).toMatch(/needs a yearly quota/)
    expect(typeProblem({ ...blank, compOff: true }, false)).toMatch(/earned by work/)
    expect(typeProblem({ ...blank, compOff: true, accrual: 'none', perYear: '0', expires: '90' }, false)).toBeNull()
    expect(typeProblem({ ...blank, code: 'Casual' }, false)).toMatch(/code/)
    expect(typeProblem({ ...blank, code: '' }, true)).toBeNull()
  })

  it('sends days as decimal strings and expiry only for a compensatory kind', () => {
    expect(typeBody(blank)).toMatchObject({ days_per_year: '12.00', carry_forward_cap: '0.00', accrual: 'monthly' })
    expect(typeBody({ ...blank, perYear: '7.5' }).days_per_year).toBe('7.5')
    expect(typeBody({ ...blank, expires: '30' })).not.toHaveProperty('expires_after_days')
    expect(typeBody({ ...blank, compOff: true, accrual: 'none', perYear: '0', expires: '30' }).expires_after_days).toBe(30)
  })
})

describe('adjustments and refusals', () => {
  it('needs a person, kind, day, a non-zero amount and a reason', () => {
    const ok = { who: 'a', typeId: 't', day: '2026-10-14', days: '-1.5', reason: 'Correction' }
    expect(adjustmentProblem(ok)).toBeNull()
    expect(adjustmentProblem({ ...ok, days: '0' })).toMatch(/other than zero/)
    expect(adjustmentProblem({ ...ok, days: 'two' })).toMatch(/other than zero/)
    expect(adjustmentProblem({ ...ok, reason: '' })).toMatch(/why/)
    expect(adjustmentProblem({ ...ok, who: '' })).toMatch(/whose/)
  })

  it('names the capability, the missing staff record and an unread slice', () => {
    const book = { caps: { ...NO_LEAVE_CAPS, request: true, manage: true }, unread: [] as never[], noRecord: false }
    expect(leaveRefusal(book, 'Approving', 'approve')).toMatch(/approve leave/)
    expect(leaveRefusal({ ...book, noRecord: true }, 'Applying', 'request')).toMatch(/no staff record/)
    expect(leaveRefusal({ ...book, unread: ['policy'] }, 'Changing the policy', 'manage', 'policy')).toMatch(/could not be read/)
    expect(leaveRefusal(book, 'Changing the policy', 'manage', 'policy')).toBeNull()
  })
})

describe('unreadNames', () => {
  it('names the parts that could not be read instead of printing their keys', () => {
    expect(unreadNames(['compOffs', 'coverRules'])).toBe('comp-offs, department cover rules')
  })
})
