import { homeOf, type MenuWho } from '@/domain/auth/menu'
import { partsFor, type HostPath } from './parts'
import { companyTab, sectionsFor } from './settings'

export interface Target {
  to: string
  params?: Record<string, string>
  search?: Record<string, unknown>
}

interface At {
  search: Record<string, unknown>
  params: Record<string, string>
}

const into =
  (to: HostPath, part: string) =>
  ({ search }: At, who: MenuWho): Target => {
    const shown = partsFor(to, who)
    return { to, search: shown.length === 0 || shown.some((p) => p.key === part) ? { part, ...search } : search }
  }
const section = (name: string): Target => ({ to: '/settings/$section', params: { section: name } })

const ASSIGN: Record<string, Target> = {
  Exceptions: { to: '/team', search: { tab: 'place' } },
  Capacity: { to: '/team', search: { tab: 'load' } },
  Rules: { ...section('assignment'), search: { tab: 'Rules' } },
  Levels: { ...section('assignment'), search: { tab: 'Levels' } },
}

const ATTEND_RULES = ['Rules and sites', 'Rules', 'Setup', 'How it works']

const RULES = {
  '/attend': ({ search }: At, who: MenuWho): Target => {
    const { tab, ...rest } = search
    if (typeof tab === 'string' && ATTEND_RULES.includes(tab)) return { ...section('attendance'), search: rest }
    return who.has('attendance.view') ? { to: '/time', search } : { to: '/me/time' }
  },
  '/leave': (at: At, who: MenuWho): Target => {
    const { tab, ...rest } = at.search
    if (tab === 'Policy') return { ...section('leave'), search: rest }
    return at.search.apply ? { to: '/me/time', search: { apply: at.search.apply } } : into('/me/time', 'leave')(at, who)
  },
  '/leave/calendar': into('/me/time', 'calendar'),
  '/mypay': (): Target => ({ to: '/me/pay' }),
  '/myperf': (): Target => ({ to: '/mywork', search: { part: 'doing' } }),
  '/loans': (at: At, who: MenuWho): Target => (partsFor('/payroll', who).some((p) => p.key === 'loans') ? into('/payroll', 'loans')(at, who) : { to: '/me/pay', search: at.search }),
  '/loans/new': (): Target => ({ to: '/me/pay', search: { ask: 'loan' } }),
  '/loans/$loanId': ({ search, params }: At): Target => ({ to: '/me/pay/loans/$loanId', params, search }),
  '/payslips': (at: At, who: MenuWho): Target => (partsFor('/payroll', who).length ? into('/payroll', 'payslips')(at, who) : { to: '/me/pay' }),
  '/intake': (): Target => ({ to: '/orders/inbox' }),
  '/leads': ({ search }: At): Target => ({ to: '/clients', search: { ...search, view: search.view === 'board' ? 'board' : 'prospects' } }),
  '/leads/new': (): Target => ({ to: '/clients', search: { add: 'prospect' } }),
  '/leads/$leadId': ({ params }: At): Target => ({ to: '/clients/prospects/$leadId', params }),
  '/linkcheck': (): Target => ({ to: '/counties', search: { f: 'bad' } }),
  '/company': ({ search }: At): Target => {
    const { tab, ...rest } = search
    return tab === 'Staff' || search.add === 'staff'
      ? { to: '/people', search: search.add === undefined ? {} : { add: search.add } }
      : { ...section(companyTab(tab) ?? 'company'), search: rest }
  },
  '/integ': () => section('integrations'),
  '/onboard': () => section('setup'),
  '/assign': ({ search }: At): Target => (typeof search.tab === 'string' && Object.hasOwn(ASSIGN, search.tab) && ASSIGN[search.tab]) || { to: '/team' },
  '/staff/$personId': ({ search, params }: At): Target => ({ to: '/people/$personId', params, search }),
  '/settings': (_: At, who: MenuWho): Target => section(sectionsFor(who)[0]?.id ?? 'appearance'),
} as const satisfies Record<string, (at: At, who: MenuWho) => Target>

type MovedPath = keyof typeof RULES

export const MOVED_PATHS = Object.keys(RULES) as readonly MovedPath[]

export function movedTo(path: string, at: At, who: MenuWho): Target {
  if (path === '/') return { to: homeOf(who) }
  const rule = (RULES as Record<string, (at: At, who: MenuWho) => Target>)[path]
  return rule ? rule(at, who) : { to: path }
}
