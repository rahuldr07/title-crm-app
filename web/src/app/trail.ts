import { ROUTE_LABEL } from '@/shared/lib/navMenu'

export interface Crumb {
  label: string
  to?: string
  search?: Record<string, string>
}

export interface TrailContext {
  may: (route: string) => boolean
  name: (personId: string) => string | undefined
  mine: (personId: string) => boolean
  lead: (leadId: string) => string | undefined
  staffParent: boolean
  role?: (roleId: string) => string | undefined
}

const OWN_PAGES: Record<string, string> = { security: 'Sign-in & security', onboard: 'Set up' }

const SECTIONS: Record<string, string> = { appearance: 'Appearance', company: 'Company', integrations: 'Integrations', setup: 'Setup checklist' }

const SUB_PAGES: Record<string, string> = { 'orders/new': 'New order', 'leads/new': 'New lead', 'leave/calendar': 'Calendar', 'loans/new': 'New request' }

const up = (route: string): Crumb => ({ label: ROUTE_LABEL[route] ?? route, to: `/${route}` })

function detail(route: string, id: string, ctx: TrailContext): Crumb[] | null {
  const sub = SUB_PAGES[`${route}/${id}`]
  if (sub) return [up(route), { label: sub }]
  const person = ctx.name(id) ?? id
  if (route === 'leads') return [up(route), { label: ctx.lead(id) ?? id }]
  if (route === 'orders' || route === 'loans' || route === 'clients') return [up(route), { label: id }]
  if (route === 'roles') return [{ label: 'Roles', to: '/company', search: { tab: 'Roles' } }, { label: id === 'new' ? 'New role' : (ctx.role?.(id) ?? id) }]
  if (route === 'payslips') return [ctx.mine(id) ? up('mypay') : up('payslips'), { label: person }]
  if (route === 'staff' || route === 'people') return [...(ctx.staffParent ? [{ label: 'Staff', to: '/company', search: { tab: 'Staff' } }] : []), { label: person }]
  return null
}

export function trailOf(pathname: string, ctx: TrailContext): Crumb[] {
  const [route, id] = pathname.split('/').filter(Boolean).map(decodeURIComponent)
  if (!route || !ctx.may(route)) return []
  if (route === 'settings') return id && SECTIONS[id] ? [{ label: SECTIONS[id] }] : []
  const label = ROUTE_LABEL[route] ?? OWN_PAGES[route]
  if (id) return detail(route, id, ctx) ?? []
  return label ? [{ label }] : []
}
