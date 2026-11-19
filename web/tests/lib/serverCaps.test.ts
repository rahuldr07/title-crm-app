import { describe, expect, it } from 'vitest'
import { capabilitiesFor, landingFor, roleKindFor, roleLabelFor, routeOf } from '@/domain/auth/serverCaps'
import { visitable } from '@/domain/auth/permissions'

const OWNER = ['orders.view', 'orders.view.all', 'orders.create', 'orders.move', 'assign.view', 'quality.rate', 'pricing', 'clients.view', 'permissions.manage', 'company.view', 'company.manage', 'settings.workflow.manage']
const READER = ['counties.view', 'clients.view']
const STAFF = ['orders.view', 'orders.move.own', 'quality.rate.own', 'quality.own', 'assign.own', 'attendance.punch', 'leave.request', 'loans.request', 'payslips.own', 'notifications.own', 'badges.view', 'privacy.request']
const LEAD = [...STAFF, 'orders.view.all', 'orders.move', 'quality.rate', 'assign.view', 'assign.manage', 'dashboard.view', 'reports.view', 'leave.approve']

describe('capabilitiesFor', () => {
  it('maps the server keys onto the keys the screens ask for', () => {
    const caps = capabilitiesFor(OWNER)
    for (const k of ['own', 'all', 'assign', 'qc', 'pricing', 'config', 'people', 'export']) expect(caps).toContain(k)
  })
  it('lets a lead reach Assignment and a QC holder the QC tab without moving every order', () => {
    expect(capabilitiesFor(['orders.view', 'assign.view'])).toContain('assign')
    expect(capabilitiesFor(['orders.view', 'quality.rate.own'])).toContain('qc')
    expect(capabilitiesFor(['orders.view', 'orders.move.own'])).not.toContain('assign')
  })
  it('keeps the server keys themselves, so the server-backed groups still read them', () => {
    expect(capabilitiesFor(OWNER)).toContain('clients.view')
  })
  it('gives a reader of reference data nothing beyond their own work', () => {
    const caps = capabilitiesFor(READER)
    expect(caps).toContain('own')
    for (const k of ['all', 'pricing', 'people', 'config', 'assign']) expect(caps).not.toContain(k)
  })
  it('gives every order only to an account that sees all of them, not to one that sees its own', () => {
    expect(capabilitiesFor(STAFF)).not.toContain('all')
    expect(capabilitiesFor(['orders.view'])).not.toContain('all')
    expect(capabilitiesFor(LEAD)).toContain('all')
  })
  it('does not invent pricing', () => {
    expect(capabilitiesFor(['orders.view', 'orders.move'])).not.toContain('pricing')
  })
})

describe('roleKindFor and roleLabelFor', () => {
  it('names the account from what it holds', () => {
    expect(roleLabelFor(capabilitiesFor(OWNER))).toBe('Company admin')
    expect(roleKindFor(capabilitiesFor(LEAD))).toBe('lead')
    expect(roleLabelFor(capabilitiesFor(LEAD))).toBe('Lead')
    expect(roleLabelFor(capabilitiesFor(READER))).toBe('Staff')
  })
  it('names a server Staff account Staff, though every role holds orders.view', () => {
    expect(roleKindFor(capabilitiesFor(STAFF))).toBe('staff')
    expect(roleLabelFor(capabilitiesFor(['orders.view']))).toBe('Staff')
  })
})

describe('landingFor', () => {
  const has = (caps: string[]) => capabilitiesFor(caps)
  it('goes to next when the server capabilities allow the screen', () => {
    expect(landingFor(has(OWNER), '/billing?x=1')).toBe('/billing?x=1')
  })
  it('falls back to the role landing when they do not', () => {
    expect(landingFor(has(READER), '/billing')).toBe('/orders')
    expect(landingFor(has(LEAD), '/billing')).toBe('/dash')
    expect(landingFor(has(OWNER), undefined)).toBe('/dash')
  })
  it('lands a server Staff account with a queue on My work, one without on Orders, and keeps both off the lead screens', () => {
    expect(landingFor(has(STAFF), undefined)).toBe('/mywork')
    expect(landingFor(has(['orders.view']), '/dash')).toBe('/orders')
    for (const route of ['dash', 'intake', 'reports']) expect(visitable((k) => has(STAFF).includes(k), route)).toBe(false)
  })
  it('reads the route from a path with a query or fragment', () => {
    expect(routeOf('/orders/4?tab=a#x')).toBe('orders')
    expect(routeOf('/')).toBe('')
  })
})

describe('visitable', () => {
  it('asks only for the capability the route needs', () => {
    const has = (k: string) => k === 'pricing'
    expect(visitable(has, 'billing')).toBe(true)
    expect(visitable(has, 'dash')).toBe(false)
    expect(visitable(has, 'orders')).toBe(true)
  })
  it('does not make a company admin of someone who can only read the company', () => {
    const staff = capabilitiesFor(['orders.view', 'orders.move.own', 'company.view', 'departments.view'])
    expect(staff).not.toContain('people')
    expect(roleLabelFor(staff)).toBe('Staff')
    const lead = capabilitiesFor(['orders.view', 'orders.view.all', 'orders.move', 'assign.view', 'company.view', 'people.view'])
    expect(lead).not.toContain('people')
    expect(roleLabelFor(lead)).toBe('Lead')
    expect(capabilitiesFor(['people.manage'])).toContain('people')
  })
  it('lets staff who may only read every order read them without running the floor', () => {
    const viewer = capabilitiesFor([...STAFF, 'orders.view.all'])
    expect(viewer).toContain('orders.view.all')
    expect(viewer).not.toContain('all')
    expect(roleLabelFor(viewer)).toBe('Staff')
  })
})
