import type { Person } from '@/data/types'
import { COTABS } from '@/data/org'
import { menuFor, whoOf, type MenuWho } from '@/domain/auth/menu'
import { can, mayVisit, roleName } from '@/domain/auth/permissions'
import { CLIENT_CAPABILITY, currentClients } from '@/domain/company/clients'
import { allOrders, orderLabel, ordersFor } from '@/domain/orders/orders'
import { currentStaff } from '@/domain/people/roster'
import { personAccess } from '@/features/configure/people/detail/personDetail'
import type { PaletteGroup, PaletteItem } from '@/shared/ui/Palette'
import { HOSTS, partsFor, type HostPath } from './parts'

const CAP = 8

export const SHORTCUT_HELP = '?'

export const RESET_DEMO = 'reset-demo'

export interface PaletteAccount {
  server: boolean
  resettable: boolean
  switchable: boolean
}

const NO_ACCOUNT: PaletteAccount = { server: false, resettable: false, switchable: false }

interface Go {
  to: string
  params?: Record<string, string>
  search?: Record<string, string>
}

const GOES: Record<string, Go> = {
  'act:order': { to: '/orders/new' },
  'act:lead': { to: '/leads/new' },
  'act:staff': { to: '/people', search: { add: 'staff' } },
  'act:leave': { to: '/me/time', search: { part: 'leave', apply: 'leave' } },
  'act:signout': { to: '/signin' },
}

const TAB = 'co:'
const PART = 'part:'
const SETTINGS: HostPath = '/settings/$section'

const section = (name: string): Go => ({ to: SETTINGS, params: { section: name } })

export function actionOf(key: string): Go | undefined {
  if (key.startsWith(TAB)) return { ...section('company'), search: { tab: key.slice(TAB.length) } }
  if (!key.startsWith(PART)) return GOES[key]
  const [host = '', part = ''] = key.slice(PART.length).split(':')
  return host === SETTINGS ? section(part) : { to: host, search: { part } }
}

const accountActions = (a: PaletteAccount): PaletteItem[] => [
  ...(a.server ? [{ key: '/security', label: 'Sign-in and security', hint: 'Account' }] : []),
  ...(a.resettable ? [{ key: RESET_DEMO, label: 'Reset demo data', hint: 'Account' }] : []),
  { key: 'act:signout', label: a.switchable ? 'Sign out or switch person' : 'Sign out', hint: 'Account' },
]

const TAB_NEEDS: Record<string, string> = { Clients: CLIENT_CAPABILITY, Payroll: 'pricing' }

const companyPages = (person: Person): PaletteItem[] =>
  mayVisit(person, 'company')
    ? COTABS.filter((t) => {
        const need = TAB_NEEDS[t]
        return t !== 'Staff' && (!need || can(person, need))
      }).map((t) => ({
        key: `${TAB}${t}`,
        label: t === 'Company' ? 'Company profile' : t === 'Payroll' ? 'Payroll settings' : t,
        hint: 'Company',
      }))
    : []

const menuPages = (who: MenuWho): PaletteItem[] => menuFor(who).flatMap((g) => g.t.map((t) => ({ key: t.to, label: t.label, hint: g.l || 'Menu' })))

const hostPages = (who: MenuWho, shown: readonly PaletteItem[]): PaletteItem[] =>
  (Object.keys(HOSTS) as HostPath[])
    .filter((host) => host === '/counties' || shown.some((p) => p.key === (host === SETTINGS ? '/settings' : host)))
    .flatMap((host) =>
      partsFor(host, who)
        .filter((p) => p.label !== HOSTS[host].label && (host !== SETTINGS || p.key !== 'company'))
        .map((p) => ({ key: `${PART}${host}:${p.key}`, label: p.label, hint: HOSTS[host].label })),
    )

const otherPages = (who: MenuWho): PaletteItem[] => [
  ...(who.has('all') ? [{ key: '/time', label: 'Team time', hint: 'People' }, { key: '/orders/inbox', label: 'Order inbox', hint: 'Orders' }] : []),
  { key: '/counties', label: 'Counties', hint: 'Reference' },
  { key: '/commitment', label: 'Commitment report', hint: 'Orders' },
]

const targetOf = (p: PaletteItem) => `${p.label} ${JSON.stringify(actionOf(p.key) ?? p.key)}`

const once = (pages: readonly PaletteItem[]): PaletteItem[] => pages.filter((p, i) => pages.findIndex((x) => targetOf(x) === targetOf(p)) === i)

const actionsFor = (who: MenuWho): PaletteItem[] => [
  ...(who.has('all') ? [{ key: 'act:order', label: 'New order', hint: 'Orders' }] : []),
  ...(who.has('pricing') ? [{ key: 'act:lead', label: 'Add lead', hint: 'Clients' }] : []),
  ...(who.has('people') ? [{ key: 'act:staff', label: 'Add staff', hint: 'People' }] : []),
  ...(partsFor('/me/time', who).some((p) => p.key === 'leave') ? [{ key: 'act:leave', label: 'Apply for leave', hint: 'Leave' }] : []),
  { key: '/settings/appearance', label: 'Appearance', hint: 'Theme, text size and density' },
  { key: SHORTCUT_HELP, label: 'Keyboard shortcuts', hint: 'Help' },
]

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
  if (!item || item.key === SHORTCUT_HELP || item.key === RESET_DEMO || item.key === 'act:signout') return
  recent = [item, ...recent.filter((x) => x.key !== item.key)].slice(0, 5)
}

export function paletteGroups(person: Person | undefined, query: string, account: PaletteAccount = NO_ACCOUNT): PaletteGroup[] {
  const who = whoOf(person)
  const pages = menuPages(who)
  const actions = person ? actionsFor(who) : []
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
    found('Pages', once([...pages, ...hostPages(who, pages), ...otherPages(who), ...companyPages(person)]), (p) => `${p.label} ${p.hint}`, (p) => p, hit),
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
      (p) => ({ key: `/people/${p.id}`, label: p.n, hint: roleName(p.r) }),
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
