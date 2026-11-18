import type { Person } from '@/data/types'
import { COTABS } from '@/data/org'
import { can, mayVisit, roleName, visibleNav } from '@/domain/auth/permissions'
import { CLIENT_CAPABILITY, currentClients } from '@/domain/company/clients'
import { allOrders, orderLabel, ordersFor } from '@/domain/orders/orders'
import { currentStaff } from '@/domain/people/roster'
import { personAccess } from '@/features/configure/people/detail/personDetail'
import type { PaletteGroup, PaletteItem } from '@/shared/ui/Palette'

const CAP = 8

export const SHORTCUT_HELP = '?'

export const THEME = 'theme'

export const RESET_DEMO = 'reset-demo'

export interface PaletteAccount {
  server: boolean
  resettable: boolean
  switchable: boolean
}

const NO_ACCOUNT: PaletteAccount = { server: false, resettable: false, switchable: false }

interface Go {
  to: string
  search?: Record<string, string>
}

const GOES: Record<string, Go> = {
  'act:order': { to: '/orders/new' },
  'act:lead': { to: '/leads/new' },
  'act:staff': { to: '/company', search: { tab: 'Staff', add: 'staff' } },
  'act:leave': { to: '/leave', search: { apply: 'leave' } },
  'act:signout': { to: '/signin' },
}

const TAB = 'co:'

export const actionOf = (key: string): Go | undefined =>
  GOES[key] ?? (key.startsWith(TAB) ? { to: '/company', search: { tab: key.slice(TAB.length) } } : undefined)

const accountActions = (a: PaletteAccount): PaletteItem[] => [
  ...(a.server ? [{ key: '/security', label: 'Sign-in and security', hint: 'Account' }] : []),
  ...(a.resettable ? [{ key: RESET_DEMO, label: 'Reset demo data', hint: 'Account' }] : []),
  { key: 'act:signout', label: a.switchable ? 'Sign out or switch person' : 'Sign out', hint: 'Account' },
]

const TAB_NEEDS: Record<string, string> = { Clients: CLIENT_CAPABILITY, Payroll: 'pricing' }

const companyPages = (person: Person): PaletteItem[] =>
  mayVisit(person, 'company')
    ? [
        ...COTABS.filter((t) => {
          const need = TAB_NEEDS[t]
          return !need || can(person, need)
        }).map((t) => ({
          key: `${TAB}${t}`,
          label: t === 'Company' ? 'Company profile' : t === 'Payroll' ? 'Payroll settings' : t,
          hint: 'Company',
        })),
        { key: '/onboard', label: 'Setup checklist', hint: 'Company' },
      ]
    : []

const actionsFor = (person: Person): PaletteItem[] => {
  const has = (k: string) => can(person, k)
  const shown = new Set(visibleNav(person).flatMap((g) => g.t.map((t) => t[1])))
  return [
    ...(has('all') && shown.has('orders') ? [{ key: 'act:order', label: 'New order', hint: 'Orders' }] : []),
    ...(has('pricing') && shown.has('leads') ? [{ key: 'act:lead', label: 'Add lead', hint: 'Leads' }] : []),
    ...(has('people') && shown.has('company') ? [{ key: 'act:staff', label: 'Add staff', hint: 'Company' }] : []),
    ...(shown.has('leave') ? [{ key: 'act:leave', label: 'Apply for leave', hint: 'Leave' }] : []),
    { key: THEME, label: 'Switch light or dark theme', hint: 'Appearance' },
    { key: SHORTCUT_HELP, label: 'Keyboard shortcuts', hint: 'Help' },
  ]
}

const words = (text: string) => ` ${text.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean).join(' ')}`

const found = <T>(
  heading: string,
  list: readonly T[],
  text: (x: T) => string,
  item: (x: T) => PaletteItem,
  hit: (text: string) => boolean,
): PaletteGroup => {
  const all = list.filter((x) => hit(words(text(x))))
  return { heading, total: all.length, items: all.slice(0, CAP).map(item) }
}

export const searchScope = (person: Person | undefined) =>
  can(person, CLIENT_CAPABILITY) ? 'pages, orders, people and clients' : 'pages, orders and people'

let recent: PaletteItem[] = []

export const rememberPick = (item: PaletteItem | undefined) => {
  if (!item || item.key === SHORTCUT_HELP || item.key === THEME || item.key === RESET_DEMO || item.key === 'act:signout') return
  recent = [item, ...recent.filter((x) => x.key !== item.key)].slice(0, 5)
}

export function paletteGroups(person: Person | undefined, query: string, account: PaletteAccount = NO_ACCOUNT, team = false): PaletteGroup[] {
  const pages = visibleNav(person, team).flatMap((g) => g.t.map(([label, route]) => ({ key: `/${route}`, label, hint: g.l })))
  const actions = person ? actionsFor(person) : []
  const terms = words(query).split(' ').filter(Boolean)
  if (!person || !terms.length) {
    const seen = recent.filter((r) => !pages.some((p) => p.key === r.key))
    return [
      ...(seen.length ? [{ heading: 'Recent', total: seen.length, items: seen }] : []),
      ...(actions.length ? [{ heading: 'Actions', total: actions.length, items: actions }] : []),
      { heading: 'Pages', total: pages.length, items: pages },
    ]
  }
  const hit = (text: string) => terms.every((t) => text.includes(` ${t}`))
  const may = (k: string) => can(person, k)
  return [
    found('Actions', [...actions, ...accountActions(account)], (a) => `${a.label} ${a.hint}`, (a) => a, hit),
    found('Pages', [...pages, ...companyPages(person)], (p) => `${p.label} ${p.hint}`, (p) => p, hit),
    found(
      'Orders',
      ordersFor(person, allOrders()),
      (o) => [o.id, o.cl, o.pr, o.prop, o.co].join(' '),
      (o) => ({ key: `/orders/${o.id}`, label: orderLabel(o), hint: o.cl }),
      hit,
    ),
    found(
      'People',
      currentStaff().filter((p) => personAccess(person.id, p.id, may).performance),
      (p) => p.n,
      (p) => ({ key: `/staff/${p.id}`, label: p.n, hint: roleName(p.r) }),
      hit,
    ),
    found(
      'Clients',
      may(CLIENT_CAPABILITY) ? currentClients() : [],
      (c) => `${c.n} ${c.dn}`,
      (c) => ({ key: `/clients/${c.n}`, label: c.n, hint: c.e }),
      hit,
    ),
  ].filter((g) => g.total > 0)
}
