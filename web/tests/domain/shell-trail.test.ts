import { describe, expect, it } from 'vitest'
import { trailOf, type TrailContext } from '@/app/trail'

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

  it('names the setup checklist, which is not in the menu, so a phone top bar still says where you are', () => {
    expect(trailOf('/onboard', ctx())).toEqual([{ label: 'Set up' }])
  })

  it('leads from the parent list to the record on a detail page', () => {
    expect(trailOf('/orders/4192254-2', ctx())).toEqual([{ label: 'Orders', to: '/orders' }, { label: '4192254-2' }])
  })

  it('names a person rather than printing their id, and a client by its name', () => {
    expect(trailOf('/staff/pd', ctx())).toEqual([{ label: 'Staff', to: '/company', search: { tab: 'Staff' } }, { label: 'Uma Sankar' }])
    expect(trailOf('/clients/VAN', ctx())).toEqual([{ label: 'Clients', to: '/clients' }, { label: 'VAN' }])
  })

  it('names a lead by its company, and falls back to the id for one it cannot find', () => {
    expect(trailOf('/leads/L-01', ctx())).toEqual([{ label: 'Leads', to: '/leads' }, { label: 'Vanderbilt Mortgage' }])
    expect(trailOf('/leads/L-99', ctx())).toEqual([{ label: 'Leads', to: '/leads' }, { label: 'L-99' }])
  })

  it('leaves the staff list out for someone who cannot open it', () => {
    expect(trailOf('/staff/pd', ctx({ staffParent: false }))).toEqual([{ label: 'Uma Sankar' }])
  })

  it('sends your own payslip back to My payslips and a colleague’s to Payslips', () => {
    expect(trailOf('/payslips/pd', ctx({ mine: (id) => id === 'pd' }))[0]).toEqual({ label: 'My payslips', to: '/mypay' })
    expect(trailOf('/payslips/pd', ctx())[0]).toEqual({ label: 'Payslips', to: '/payslips' })
  })

  it('names the sub-pages that are not records', () => {
    expect(trailOf('/orders/new', ctx())).toEqual([{ label: 'Orders', to: '/orders' }, { label: 'New order' }])
    expect(trailOf('/leave/calendar', ctx())).toEqual([{ label: 'Leave', to: '/leave' }, { label: 'Calendar' }])
    expect(trailOf('/leads/new', ctx())).toEqual([{ label: 'Leads', to: '/leads' }, { label: 'New lead' }])
  })

  it('uses the page’s own heading for Security', () => {
    expect(trailOf('/security', ctx())).toEqual([{ label: 'Sign-in & security' }])
  })

  it('shows nothing on a page that does not exist or that the person may not open', () => {
    expect(trailOf('/nowhere', ctx())).toEqual([])
    expect(trailOf('/reports', ctx({ may: (r) => r !== 'reports' }))).toEqual([])
  })
})
