import { describe, expect, it } from 'vitest'
import { movedTo } from '@/app/redirects'
import { whoOf } from '@/domain/auth/menu'
import { personById } from '@/domain/people/roster'
import { must } from './must'

const ADMIN = whoOf(must(personById('hw'), 'Harry'))
const STAFF = whoOf(must(personById('us'), 'Uma'))
const at = (search: Record<string, unknown> = {}, params: Record<string, string> = {}) => ({ search, params })

describe('an old address', () => {
  it('opens the person’s home at the root', () => {
    expect(movedTo('/', at(), ADMIN)).toEqual({ to: '/dash' })
    expect(movedTo('/', at(), STAFF)).toEqual({ to: '/mywork' })
  })

  it('sends the old personal screens to My time, My pay and My work, keeping the part asked for', () => {
    expect(movedTo('/leave', at({ apply: 'leave' }), STAFF)).toEqual({ to: '/me/time', search: { apply: 'leave' } })
    expect(movedTo('/leave', at({ q: 'x' }), ADMIN)).toEqual({ to: '/me/time', search: { part: 'leave', q: 'x' } })
    expect(movedTo('/leave/calendar', at(), ADMIN)).toEqual({ to: '/me/time', search: { part: 'calendar' } })
    expect(movedTo('/mypay', at(), STAFF)).toEqual({ to: '/me/pay' })
    expect(movedTo('/myperf', at(), STAFF)).toEqual({ to: '/mywork', search: { part: 'doing' } })
    expect(movedTo('/loans', at(), ADMIN)).toEqual({ to: '/me/pay', search: { part: 'loans' } })
    expect(movedTo('/loans/new', at(), STAFF)).toEqual({ to: '/me/pay', search: { ask: 'loan' } })
    expect(movedTo('/loans/$loanId', at({}, { loanId: 'L1' }), STAFF)).toEqual({ to: '/me/pay/loans/$loanId', params: { loanId: 'L1' }, search: {} })
  })

  it('sends a team part the person cannot open to their own page on the same host', () => {
    expect(movedTo('/leave', at({ q: 'x' }), STAFF)).toEqual({ to: '/me/time', search: { q: 'x' } })
    expect(movedTo('/leave/calendar', at(), STAFF)).toEqual({ to: '/me/time', search: {} })
    expect(movedTo('/loans', at(), STAFF)).toEqual({ to: '/me/pay', search: {} })
    expect(movedTo('/payslips', at(), STAFF)).toEqual({ to: '/payroll', search: { part: 'payslips' } })
  })

  it('sends attendance to Team time for someone who reads it, to My time for everyone else, and its rules to Settings', () => {
    expect(movedTo('/attend', at({ tab: 'Month' }), ADMIN)).toEqual({ to: '/time', search: { tab: 'Month' } })
    expect(movedTo('/attend', at({ tab: 'Month' }), STAFF)).toEqual({ to: '/me/time' })
    expect(movedTo('/attend', at({ tab: 'How it works' }), ADMIN)).toEqual({ to: '/settings/$section', params: { section: 'attendance' }, search: {} })
    expect(movedTo('/leave', at({ tab: 'Policy' }), ADMIN)).toEqual({ to: '/settings/$section', params: { section: 'leave' }, search: {} })
  })

  it('sends leads to the prospects under Clients, and a lead to its prospect page', () => {
    expect(movedTo('/leads', at(), ADMIN)).toEqual({ to: '/clients', search: { view: 'prospects' } })
    expect(movedTo('/leads', at({ view: 'board' }), ADMIN)).toEqual({ to: '/clients', search: { view: 'board' } })
    expect(movedTo('/leads/new', at(), ADMIN)).toEqual({ to: '/clients', search: { add: 'prospect' } })
    expect(movedTo('/leads/$leadId', at({}, { leadId: 'l1' }), ADMIN)).toEqual({ to: '/clients/prospects/$leadId', params: { leadId: 'l1' } })
  })

  it('sends Company’s tabs to their Settings sections and its staff list to People', () => {
    expect(movedTo('/company', at({ tab: 'Roles' }), ADMIN)).toEqual({ to: '/settings/$section', params: { section: 'roles' }, search: {} })
    expect(movedTo('/company', at({ tab: 'Staff' }), ADMIN)).toEqual({ to: '/people', search: {} })
    expect(movedTo('/company', at({ add: 'staff' }), ADMIN)).toEqual({ to: '/people', search: { add: 'staff' } })
    expect(movedTo('/company', at(), ADMIN)).toEqual({ to: '/settings/$section', params: { section: 'company' }, search: {} })
    expect(movedTo('/integ', at(), ADMIN)).toEqual({ to: '/settings/$section', params: { section: 'integrations' } })
    expect(movedTo('/onboard', at(), ADMIN)).toEqual({ to: '/settings/$section', params: { section: 'setup' } })
    expect(movedTo('/settings', at(), STAFF)).toEqual({ to: '/settings/$section', params: { section: 'appearance' } })
  })

  it('sends the rest to the screen that took their place', () => {
    expect(movedTo('/payslips', at(), ADMIN)).toEqual({ to: '/payroll', search: { part: 'payslips' } })
    expect(movedTo('/intake', at(), ADMIN)).toEqual({ to: '/orders/inbox' })
    expect(movedTo('/linkcheck', at(), STAFF)).toEqual({ to: '/counties', search: { f: 'bad' } })
    expect(movedTo('/assign', at({ tab: 'Exceptions' }), ADMIN)).toEqual({ to: '/team', search: { tab: 'place' } })
    expect(movedTo('/assign', at({ tab: 'Rules' }), ADMIN)).toEqual({ to: '/settings/$section', params: { section: 'assignment' }, search: { tab: 'Rules' } })
    expect(movedTo('/assign', at({ tab: 'toString' }), ADMIN)).toEqual({ to: '/team' })
    expect(movedTo('/staff/$personId', at({ tab: 'Time' }, { personId: 'pd' }), ADMIN)).toEqual({ to: '/people/$personId', params: { personId: 'pd' }, search: { tab: 'Time' } })
    expect(movedTo('/orders', at(), ADMIN)).toEqual({ to: '/orders' })
  })
})
