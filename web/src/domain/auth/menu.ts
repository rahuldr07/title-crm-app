import type { Person } from '@/data/types'
import { companyStore } from '@/domain/company/companyStore'
import { MENU, type NavGroup } from '@/shared/lib/navMenu'
import { authorityFor, can } from './permissions'

export interface MenuWho {
  has: (capability: string) => boolean
  server: boolean
  queue: boolean
  checks: boolean
}

export const accountWho = (has: MenuWho['has']): MenuWho => ({ has, server: true, queue: has('assign.own'), checks: has('quality.rate') })

export function whoOf(person: Person | undefined): MenuWho {
  const has = (k: string) => can(person, k)
  if (person && authorityFor(person) === 'server') return accountWho(has)
  const deps = person?.dep ?? []
  return { has, server: false, queue: deps.length > 0, checks: deps.some((n) => companyStore.get().depts.some((d) => d.n === n && d.qc)) }
}

const any = (w: MenuWho, ...keys: string[]) => keys.some((k) => w.has(k))

const SHOW: Record<string, (w: MenuWho) => boolean> = {
  '/dash': (w) => w.has('all'),
  '/mywork': (w) => w.has('own') && w.queue,
  '/orders': () => true,
  '/team': (w) => w.has('assign') || (w.has('qc') && w.checks),
  '/approvals': (w) => any(w, 'leave.approve', 'attendance.approve', 'loans.approve') || (!w.server && any(w, 'payroll.prepare', 'payroll.manage')),
  '/counties': (w) => !w.has('all') || (w.has('assign') && !w.has('people')),
  '/clients': (w) => w.has('pricing') && w.has('clients.view'),
  '/billing': (w) => w.has('pricing') && w.has('invoices.view'),
  '/people': (w) => w.has('people'),
  '/performance': (w) => w.has('people') || w.has('assign'),
  '/time': (w) => w.has('all') && (w.has('people') || w.has('assign')),
  '/payroll': (w) => w.has('pricing') && any(w, 'pay.view', 'payroll.view'),
  '/hiring': (w) => w.has('people') && any(w, 'hiring.view', 'recruitment.view'),
  '/petty': (w) => w.has('pricing') && any(w, 'petty.view', 'petty_cash.view'),
  '/reports': (w) => w.has('all'),
  '/settings': (w) => any(w, 'people', 'config'),
  '/me/time': (w) => !w.server || w.has('leave.request'),
  '/me/pay': (w) => !w.server || w.has('payslips.own'),
}

export function menuFor(who: MenuWho): NavGroup[] {
  const [first, ...rest] = MENU.map((g) => ({ l: g.l, t: g.t.filter((t) => SHOW[t.to]?.(who)) }))
  if (!first) return []
  const joins = (g: NavGroup) => (g.l === 'Me' ? !who.has('all') : g.l !== '' && g.t.length === 1)
  return [{ l: first.l, t: [...first.t, ...rest.filter(joins).flatMap((g) => g.t)] }, ...rest.filter((g) => !joins(g))].filter((g) => g.t.length > 0)
}

const TEAM_BAR = ['/dash', '/orders', '/chat', '/approvals', '/team']
const OWN_BAR = ['/mywork', '/orders', '/chat', '/me/time', '/me/pay']

export function barFor(who: MenuWho): string[] {
  const shown = menuFor(who).flatMap((g) => g.t.map((t) => t.to))
  return (who.has('all') ? TEAM_BAR : OWN_BAR).filter((to) => to === '/chat' || shown.includes(to))
}

export const homeOf = (who: MenuWho): string => menuFor(who)[0]?.t[0]?.to ?? '/orders'
