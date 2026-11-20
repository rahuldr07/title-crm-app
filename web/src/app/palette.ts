import type { Order, Person } from '@/data/types'
import { curStageOf } from '@/domain/assignment/sla'
import { stageName } from '@/domain/company/naming'
import { statusName } from '@/domain/company/statuses'
import { ownerOf } from '@/domain/orders/ordersFilter'
import { dueMeta } from '@/domain/orders/orderState'
import { menuFor, whoOf, type MenuWho } from '@/domain/auth/menu'
import { can, roleName } from '@/domain/auth/permissions'
import { CLIENT_CAPABILITY, currentClients } from '@/domain/company/clients'
import { allOrders, ordersSeenBy } from '@/domain/orders/orders'
import { currentStaff } from '@/domain/people/roster'
import { personAccess } from '@/features/configure/people/detail/personDetail'
import type { PaletteGroup, PaletteItem } from '@/shared/ui/Palette'
import { HOSTS, partsFor, type HostPath } from './parts'
import { sectionsFor } from './settings'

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
  'act:lead': { to: '/clients', search: { add: 'prospect' } },
  'act:staff': { to: '/people', search: { add: 'staff' } },
  'act:leave': { to: '/me/time', search: { apply: 'leave' } },
  'act:fix': { to: '/me/time', search: { apply: 'fix' } },
  'act:adv': { to: '/me/time', search: { apply: 'adv' } },
  'act:claim': { to: '/me/pay', search: { ask: 'claim' } },
  'act:signout': { to: '/signin' },
}

const SECTION = 'set:'
const PART = 'part:'
const ORDERS_Q = 'orders-q:'

export function actionOf(key: string): Go | undefined {
  if (key.startsWith(ORDERS_Q)) return { to: '/orders', search: { q: key.slice(ORDERS_Q.length) } }
  if (key.startsWith(SECTION)) return { to: '/settings/$section', params: { section: key.slice(SECTION.length) } }
  if (!key.startsWith(PART)) return GOES[key]
  const [host = '', part = ''] = key.slice(PART.length).split(':')
  return { to: host, search: { part } }
}

const accountActions = (a: PaletteAccount): PaletteItem[] => [
  ...(a.server ? [{ key: '/security', label: 'Sign-in and security', hint: 'Account' }] : []),
  ...(a.resettable ? [{ key: RESET_DEMO, label: 'Reset demo data', hint: 'Account' }] : []),
  { key: 'act:signout', label: a.switchable ? 'Sign out or switch person' : 'Sign out', hint: 'Account' },
]

const sectionPages = (who: MenuWho): PaletteItem[] =>
  sectionsFor(who)
    .filter((x) => x.group !== 'You')
    .map((x) => ({ key: `${SECTION}${x.id}`, label: x.label, hint: 'Settings' }))

const menuPages = (who: MenuWho): PaletteItem[] => menuFor(who).flatMap((g) => g.t.map((t) => ({ key: t.to, label: t.label, hint: g.l || 'Menu' })))

const hostPages = (who: MenuWho, shown: readonly PaletteItem[]): PaletteItem[] =>
  (Object.keys(HOSTS) as HostPath[])
    .filter((host) => shown.some((p) => p.key === host))
    .flatMap((host) =>
      partsFor(host, who)
        .filter((p) => p.label !== HOSTS[host].label)
        .map((p) => ({ key: `${PART}${host}:${p.key}`, label: p.label, hint: HOSTS[host].label })),
    )

const otherPages = (who: MenuWho): PaletteItem[] => [
  ...(who.queue ? [{ key: `${PART}/mywork:doing`, label: 'How I’m doing', hint: 'My work' }] : []),
  ...(who.has('all') ? [{ key: '/time', label: 'Team time', hint: 'People' }, { key: '/orders/inbox', label: 'Order inbox', hint: 'Orders' }] : []),
  { key: '/counties', label: 'Counties', hint: 'Reference' },
  { key: '/commitment', label: 'Commitment report', hint: 'Orders' },
]

const targetOf = (p: PaletteItem) => `${p.label} ${JSON.stringify(actionOf(p.key) ?? p.key)}`

const once = (pages: readonly PaletteItem[]): PaletteItem[] => pages.filter((p, i) => pages.findIndex((x) => targetOf(x) === targetOf(p)) === i)

const actionsFor = (who: MenuWho): PaletteItem[] => [
  ...(who.has('all') ? [{ key: 'act:order', label: 'New order', hint: 'Orders' }] : []),
  ...(who.has('pricing') ? [{ key: 'act:lead', label: 'Add prospect', hint: 'Clients' }] : []),
  ...(who.has('people') ? [{ key: 'act:staff', label: 'Add a person', hint: 'People' }] : []),
  ...(partsFor('/me/time', who).length
    ? [
        { key: 'act:leave', label: 'Apply for leave', hint: 'Leave' },
        { key: '/me/time', label: 'Check in or out', hint: 'My time' },
        { key: 'act:fix', label: 'Ask for a punch correction', hint: 'My time' },
        { key: 'act:adv', label: 'Ask for an advance', hint: 'My pay' },
      ]
    : []),
  ...(partsFor('/me/pay', who).length
    ? [
        { key: 'act:claim', label: 'File a claim', hint: 'My pay' },
        { key: '/me/pay', label: 'Open my payslips', hint: 'My pay' },
      ]
    : []),
  { key: '/me/profile', label: 'My profile', hint: 'Account' },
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

const orderHit = (o: Order): string => {
  const stage = o.stt === 'upload' ? 'RTS' : curStageOf(o)
  const due = dueMeta(o.due, o.sentAt, o.srv?.standing)
  return [o.id, [o.co, o.st].filter(Boolean).join(', '), stage ? stageName(stage) : statusName(o.stt), due.tone === 'done' ? due.rel : due.late ? `${due.late} late` : `due ${due.rel}`].filter(Boolean).join(' · ')
}

export const withAll = (g: PaletteGroup, query: string): PaletteGroup =>
  g.total > g.items.length
    ? { heading: `${g.heading} · ${g.items.length} of ${g.total}`, total: g.items.length + 1, items: [...g.items, { key: `${ORDERS_Q}${query.trim()}`, label: `See all ${g.total} in Orders`, hint: 'Orders' }] }
    : g

let recent: PaletteItem[] = []

export const rememberPick = (item: PaletteItem | undefined) => {
  if (!item || item.key === SHORTCUT_HELP || item.key === RESET_DEMO || item.key === 'act:signout') return
  recent = [item, ...recent.filter((x) => x.key !== item.key)].slice(0, 5)
}

export function paletteGroups(person: Person | undefined, query: string, account: PaletteAccount = NO_ACCOUNT): PaletteGroup[] {
  const who = whoOf(person)
  const pages = menuPages(who)
  const actions = person ? actionsFor(who).filter((a) => !(account.server && a.key === 'act:claim')) : []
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
    found('Pages', once([...pages, ...hostPages(who, pages), ...otherPages(who), ...sectionPages(who)]), (p) => `${p.label} ${p.hint}`, (p) => p, hit),
    withAll(
      found(
        'Orders',
        account.server ? [] : ordersSeenBy(person, allOrders()).sort((a, b) => Number(ownerOf(b) === person.id) - Number(ownerOf(a) === person.id) || +a.due - +b.due),
        (o) => [o.id, o.cl, o.pr, o.prop, o.co].join(' '),
        (o) => ({ key: `/orders/${o.id}`, label: orderHit(o), hint: ownerOf(o) === person.id ? 'Mine' : o.cl }),
        hit,
      ),
      query,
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
