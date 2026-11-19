import { homeOf, type MenuWho } from '@/domain/auth/menu'
import { partsFor } from './parts'

export interface Target {
  to: string
  params?: Record<string, string>
  search?: Record<string, unknown>
}

interface At {
  search: Record<string, unknown>
  params: Record<string, string>
}

const into = (to: string, part: string) => ({ search }: At): Target => ({ to, search: { part, ...search } })
const section = (name: string): Target => ({ to: '/settings/$section', params: { section: name } })

const RULES = {
  '/attend': ({ search }: At, who: MenuWho): Target => (who.has('attendance.view') ? { to: '/time', search } : { to: '/me/time', search: { part: 'time' } }),
  '/leave': into('/me/time', 'leave'),
  '/leave/calendar': into('/me/time', 'calendar'),
  '/mypay': (): Target => ({ to: '/me/pay' }),
  '/myperf': (): Target => ({ to: '/mywork', search: { part: 'doing' } }),
  '/loans': into('/me/pay', 'loans'),
  '/loans/$loanId': ({ search, params }: At): Target => ({ to: '/me/pay/loans/$loanId', params, search }),
  '/payslips': into('/payroll', 'payslips'),
  '/intake': (): Target => ({ to: '/orders/inbox' }),
  '/leads': into('/clients', 'prospects'),
  '/leads/$leadId': ({ params }: At): Target => ({ to: '/clients/prospects/$leadId', params }),
  '/linkcheck': (): Target => ({ to: '/counties', search: { part: 'links' } }),
  '/company': ({ search }: At): Target =>
    search.tab === 'Staff' || search.add === 'staff'
      ? { to: '/people', search: search.add === undefined ? {} : { add: search.add } }
      : { ...section('company'), search },
  '/integ': () => section('integrations'),
  '/onboard': () => section('setup'),
  '/assign': ({ search }: At): Target => (search.tab === 'Desk' ? { to: '/team' } : { to: '/team', search: { part: 'assign', ...search } }),
  '/staff/$personId': ({ search, params }: At): Target => ({ to: '/people/$personId', params, search }),
  '/settings': (_: At, who: MenuWho): Target => {
    const first = partsFor('/settings/$section', who)[0]
    return first ? section(first.key) : { to: '/settings/appearance' }
  },
} as const satisfies Record<string, (at: At, who: MenuWho) => Target>

type MovedPath = keyof typeof RULES

export const MOVED_PATHS = Object.keys(RULES) as readonly MovedPath[]

export function movedTo(path: string, at: At, who: MenuWho): Target {
  if (path === '/') return { to: homeOf(who) }
  const rule = (RULES as Record<string, (at: At, who: MenuWho) => Target>)[path]
  return rule ? rule(at, who) : { to: path }
}
