import { describe, expect, it } from 'vitest'
import { trailOf, type TrailContext } from '@/app/crumbs'

const ctx = (over: Partial<TrailContext> = {}): TrailContext => ({
  may: () => true,
  name: (id) => (id === 'pd' ? 'Uma Sankar' : undefined),
  mine: () => false,
  lead: (id) => (id === 'L-01' ? 'Vanderbilt Mortgage' : undefined),
  staffParent: true,
  ...over,
})

describe('the top bar trail', () => {
  it('names a root page once, with no link', () => {
    expect(trailOf('/orders', ctx())).toEqual([{ label: 'Orders' }])
  })

  it('leads from the parent list to the record on a detail page', () => {
    expect(trailOf('/orders/4192254-2', ctx())).toEqual([{ label: 'Orders', to: '/orders' }, { label: '4192254-2' }])
  })

  it('names a person rather than printing their id, and a client by its name', () => {
    expect(trailOf('/people/pd', ctx())).toEqual([{ label: 'People', to: '/people' }, { label: 'Uma Sankar' }])
    expect(trailOf('/clients/VAN', ctx())).toEqual([{ label: 'Clients', to: '/clients' }, { label: 'VAN' }])
  })

  it('names a prospect by its company under Clients, and falls back to the id for one it cannot find', () => {
    expect(trailOf('/clients/prospects/L-01', ctx())).toEqual([{ label: 'Clients', to: '/clients' }, { label: 'Vanderbilt Mortgage' }])
    expect(trailOf('/clients/prospects/L-99', ctx())).toEqual([{ label: 'Clients', to: '/clients' }, { label: 'L-99' }])
  })

  it('leads a person page back to Team for a lead who cannot open People, and to nothing otherwise', () => {
    expect(trailOf('/people/pd', ctx({ staffParent: false, teamParent: true }))).toEqual([{ label: 'Team', to: '/team' }, { label: 'Uma Sankar' }])
    expect(trailOf('/people/pd', ctx({ staffParent: false }))).toEqual([{ label: 'Uma Sankar' }])
  })

  it('sends your own payslip back to My pay and a colleague’s to Payroll’s payslips', () => {
    expect(trailOf('/payslips/pd', ctx({ mine: (id) => id === 'pd' }))[0]).toEqual({ label: 'My pay', to: '/me/pay' })
    expect(trailOf('/payslips/pd', ctx())[0]).toEqual({ label: 'Payroll', to: '/payroll', search: { part: 'payslips' } })
  })

  it('names the sub-pages that are not records', () => {
    expect(trailOf('/orders/new', ctx())).toEqual([{ label: 'Orders', to: '/orders' }, { label: 'New order' }])
    expect(trailOf('/orders/inbox', ctx())).toEqual([{ label: 'Orders', to: '/orders' }, { label: 'Inbox' }])
  })

  it('puts Security and My profile under Account', () => {
    expect(trailOf('/security', ctx())).toEqual([{ label: 'Account' }, { label: 'Security' }])
    expect(trailOf('/me/profile', ctx())).toEqual([{ label: 'Account' }, { label: 'My profile' }])
  })

  it('names a Settings section by its title, and nothing for one it does not know', () => {
    const section = (id: string) => (id === 'roles' ? 'Roles and access' : undefined)
    expect(trailOf('/settings/roles', ctx({ section }))).toEqual([{ label: 'Settings' }, { label: 'Roles and access' }])
    expect(trailOf('/settings/nowhere', ctx({ section }))).toEqual([])
  })

  it('shows nothing on a page that does not exist or that the person may not open', () => {
    expect(trailOf('/nowhere', ctx())).toEqual([])
    expect(trailOf('/reports', ctx({ may: (r) => r !== '/reports' && r !== 'reports' }))).toEqual([])
    expect(trailOf('/orders/inbox', ctx({ may: (r) => r !== 'intake' }))).toEqual([])
  })
})
