import { MENU, itemAt } from '@/shared/lib/navMenu'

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
  teamParent?: boolean
  role?: (roleId: string) => string | undefined
  loan?: (loanId: string) => string | undefined
  section?: (id: string) => string | undefined
}

const labelOf = (to: string) => MENU.flatMap((g) => g.t).find((t) => t.to === to)?.label ?? to

const up = (to: string, part?: string): Crumb => ({ label: labelOf(to), to, ...(part ? { search: { part } } : {}) })

const FIXED: Record<string, Crumb[]> = {
  '/security': [{ label: 'Account' }, { label: 'Security' }],
  '/me/profile': [{ label: 'Account' }, { label: 'My profile' }],
  '/commitment': [{ label: 'Commitment report' }],
  '/orders/new': [up('/orders'), { label: 'New order' }],
  '/orders/inbox': [up('/orders'), { label: 'Inbox' }],
}

const GATES: Record<string, string> = { '/orders/inbox': 'intake', roles: 'company' }

function detail(parts: string[], ctx: TrailContext): Crumb[] {
  const id = parts.at(-1) ?? ''
  const under = parts.slice(0, -1).join('/')
  const person = ctx.name(id) ?? id
  if (under === 'orders' || under === 'clients') return [up(`/${under}`), { label: id }]
  if (under === 'billing') return [up('/billing'), { label: id === 'draft' ? 'Draft' : /^INV-/.test(id) ? id : 'Invoice' }]
  if (under === 'clients/prospects') return [up('/clients'), { label: ctx.lead(id) ?? id }]
  if (under === 'me/pay/loans') {
    const owner = ctx.loan?.(id)
    return [owner && !ctx.mine(owner) ? { ...up('/me/pay', 'loans'), label: 'All loans' } : up('/me/pay'), { label: id }]
  }
  if (under === 'people') return [...(ctx.staffParent ? [up('/people')] : ctx.teamParent ? [up('/team')] : []), { label: person }]
  if (under === 'payslips') return [ctx.mine(id) ? up('/me/pay') : up('/payroll', 'payslips'), { label: person }]
  if (under === 'roles') return [{ label: labelOf('/settings') }, { label: 'Roles and access', to: '/settings/roles' }, { label: id === 'new' ? 'New role' : (ctx.role?.(id) ?? id) }]
  if (under === 'settings') {
    const label = ctx.section?.(id)
    return label ? [{ label: labelOf('/settings') }, { label }] : []
  }
  return []
}

export function trailOf(pathname: string, ctx: TrailContext): Crumb[] {
  const parts = pathname.split('/').filter(Boolean).map(decodeURIComponent)
  const path = `/${parts.join('/')}`
  const item = itemAt(path)
  const [route] = parts
  const open = route === 'settings' || (route === 'people' && parts.length > 1)
  if (!route || (!open && !ctx.may(GATES[path] ?? GATES[route] ?? item?.to ?? route))) return []
  return FIXED[path] ?? (item?.to === path ? [{ label: item.label }] : detail(parts, ctx))
}
