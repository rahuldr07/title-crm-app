import type { Person } from '@/data/types'
import { menuFor, whoOf, type MenuWho } from '@/domain/auth/menu'
import { allOrders, ordersSeenBy } from '@/domain/orders/orders'
import type { Recent } from '@/domain/search/recents'
import { FILLER, startsWord, strengthOf, words } from '@/shared/lib/words'
import type { PaletteGroup, PaletteItem } from '@/shared/ui/Palette'
import { HOSTS, partsFor, type HostPath } from '@/app/parts'
import { SECTIONS, sectionLabel, sectionsFor } from '@/app/settings'
import { currentAppearance } from '@/shared/lib/appearance'
import { SECTION_WORDS } from '@/app/settingsFind'

const CAP = 5

export const SHORTCUT_HELP = '?'

export const RESET_DEMO = 'reset-demo'

export interface PaletteAccount {
  server: boolean
  resettable: boolean
  switchable: boolean
}

export interface Go {
  to: string
  params?: Record<string, string>
  search?: Record<string, string>
}

export interface LocalItem extends PaletteItem {
  kind: 'do' | 'page' | 'setting'
  also: string
}

export interface LocalGroup extends PaletteGroup {
  items: LocalItem[]
  strength: number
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

const ALSO: Record<string, string> = {
  'act:order': 'create add',
  'act:staff': 'new employee staff joiner hire',
  'act:leave': 'holiday day off vacation sick absent time casual',
  '/me/time': 'attendance punch clock login start',
  'act:fix': 'forgot missed attendance fix wrong',
  'act:adv': 'loan money salary',
  'act:claim': 'reimbursement expense bill travel',
  '/me/pay': 'salary pay slip payslip',
  '/settings/appearance': 'settings dark mode night light theme text size font density',
  '/orders': 'list all',
  '/mywork': 'queue tasks',
  '/orders/inbox': 'email new mail drafts',
  '/counties': 'record website links',
  '/clients': 'customers law firms',
  '/billing': 'bills billing',
  '/people': 'staff team employees',
  '/time': 'attendance who is in',
}

const APPLIES = ['attendance', 'leave', 'holidays', 'turnaround', 'loans']

const OFTEN = ['act:leave', '/me/time']

const ORDER_KEY = /^\/orders\/(?!inbox$|new$)[^/]+$/

const SECTION = 'set:'
const PART = 'part:'

export function actionOf(key: string): Go | undefined {
  const at = key.indexOf('?')
  if (at > 0) return { to: key.slice(0, at), search: Object.fromEntries(new URLSearchParams(key.slice(at + 1))) }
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

const sectionPages = (who: MenuWho): PaletteItem[] => {
  const ui = currentAppearance().ui
  const shown = sectionsFor(who, ui)
  return [
    ...shown.filter((x) => x.group !== 'You').map((x) => ({ key: `${SECTION}${x.id}`, label: x.label, hint: `Settings › ${x.group}` })),
    ...SECTIONS.filter((x) => APPLIES.includes(x.id) && !shown.some((s) => s.id === x.id)).map((x) => ({ key: `${SECTION}${x.id}`, label: sectionLabel(x, ui), hint: 'Set by your admin', locked: true })),
  ]
}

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

const tag =
  (kind: LocalItem['kind']) =>
  (p: PaletteItem): LocalItem => ({ ...p, kind, also: p.key.startsWith(SECTION) ? `settings ${SECTION_WORDS[p.key.slice(SECTION.length)] ?? ''}` : (ALSO[p.key] ?? '') })

const pagesOf = (who: MenuWho): PaletteItem[] => {
  const menu = menuPages(who)
  return once([...menu, ...hostPages(who, menu), ...otherPages(who)])
}

export const rememberedOf = (item: PaletteItem & { kind?: LocalItem['kind'] }): Recent | undefined =>
  ORDER_KEY.test(item.key)
    ? { key: item.key, label: item.key.slice('/orders/'.length) }
    : item.kind === 'page' || item.kind === 'setting'
      ? { key: item.key, label: item.label }
      : undefined

export const termsOf = (text: string): string[] => words(text).filter((w) => !FILLER.has(w) || /^orders?$/.test(w))

export function localGroups(person: Person | undefined, text: string, account: PaletteAccount): LocalGroup[] {
  const typed = termsOf(text)
  if (!person || !typed.length) return []
  const who = whoOf(person)
  const kinds: [LocalItem['kind'], string, PaletteItem[]][] = [
    ['do', 'Things you can do', [...actionsFor(who).filter((a) => !(account.server && a.key === 'act:claim')), ...accountActions(account)]],
    ['page', 'Pages', pagesOf(who)],
    ['setting', 'Settings', sectionPages(who)],
  ]
  return kinds.flatMap(([kind, heading, list]) => {
    const hits = list
      .map(tag(kind))
      .filter((i) => typed.every((w) => startsWord(`${i.label} ${i.hint} ${i.also}`, w)))
      .map((item) => ({ item, strength: strengthOf(item.label, typed) }))
      .sort((a, b) => b.strength - a.strength)
    return hits.length ? [{ heading, total: hits.length, items: hits.slice(0, CAP).map((h) => h.item), strength: hits[0]?.strength ?? 1 }] : []
  })
}

export function homeGroups(person: Person | undefined, recents: readonly Recent[], desk: PaletteItem[], waiting: PaletteItem[]): PaletteGroup[] {
  const who = whoOf(person)
  const known = new Set(person ? [...pagesOf(who), ...sectionPages(who).filter((p) => !p.locked)].map((p) => p.key) : [])
  const orders = who.server || !person ? null : new Set(ordersSeenBy(person, allOrders()).map((o) => `/orders/${o.id}`))
  const seen = recents.filter((r) => (ORDER_KEY.test(r.key) ? (orders?.has(r.key) ?? true) : known.has(r.key))).slice(0, CAP)
  const often = person ? actionsFor(who).filter((a) => OFTEN.includes(a.key)) : []
  return [
    { heading: 'On your desk now', items: desk },
    { heading: 'Waiting to be assigned', items: waiting },
    { heading: 'Opened lately', items: seen.map((r) => ({ key: r.key, label: r.label, kind: r.key.startsWith(SECTION) ? ('setting' as const) : ('page' as const), hint: ORDER_KEY.test(r.key) ? 'Order' : r.key.startsWith(SECTION) ? 'Settings' : 'Page' })) },
    { heading: 'Often used', items: often },
  ]
    .filter((g) => g.items.length)
    .map((g) => ({ ...g, total: g.items.length }))
}

export const TRIES = (lead: boolean): { label: string; text: string }[] => [
  { label: 'Rush due today', text: 'rush due today' },
  { label: 'Late', text: 'late' },
  lead ? { label: 'Unassigned', text: 'unassigned' } : { label: 'Mine', text: 'mine' },
  { label: 'Apply for leave', text: 'apply for leave' },
]
