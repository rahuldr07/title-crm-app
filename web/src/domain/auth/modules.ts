import { PERMISSIONS, type Permission, type PermissionScope } from './registry'
import { SCOPES, clip, type Area, type Grants } from './grants'

export type Action = 'view' | 'create' | 'edit' | 'approve' | 'export' | 'configure'
export type ScopeSide = 'see' | 'act'

export const ACTIONS: readonly [Action, string][] = [
  ['view', 'View'],
  ['create', 'Create'],
  ['edit', 'Edit'],
  ['approve', 'Approve'],
  ['export', 'Export'],
  ['configure', 'Configure'],
]

export interface Row {
  area: Area
  label: string
  cells: Partial<Record<Action, readonly Permission[]>>
  more: readonly Permission[]
}

export interface Module {
  key: string
  label: string
  rows: readonly Row[]
}

const row = (area: Area, label: string, cells: Row['cells'], more: readonly Permission[] = []): Row => ({ area, label, cells, more })

export const MODULES: readonly Module[] = [
  {
    key: 'production',
    label: 'Production',
    rows: [
      row('orders', 'Orders', { view: ['orders.view'], create: ['orders.create'], edit: ['orders.work', 'orders.move', 'orders.charges'], export: ['orders.export'] }, ['orders.edit', 'orders.cancel', 'orders.reopen', 'orders.backdate', 'orders.override', 'intake.view', 'intake.manage']),
      row('assignment', 'Assignment', { view: ['assign.view'], edit: ['assign.manage'], configure: ['assign.settings'] }),
      row('quality', 'Quality', { view: ['quality.view'], approve: ['quality.rate'], configure: ['quality.settings'] }),
      row('reports', 'Reports', { view: ['reports.view'], export: ['reports.export'] }),
    ],
  },
  {
    key: 'sales',
    label: 'Sales',
    rows: [
      row('leads', 'Leads', { view: ['leads.view'], edit: ['leads.manage'], export: ['leads.export'] }),
      row('clients', 'Clients', { view: ['clients.view'], edit: ['clients.manage'] }),
      row('invoices', 'Invoices', { view: ['invoices.view'], edit: ['invoices.manage'], export: ['invoices.export'] }, ['invoices.payments']),
    ],
  },
  {
    key: 'hr',
    label: 'People and HR',
    rows: [
      row('people', 'Staff records', { view: ['people.view'], edit: ['people.manage'], configure: ['departments.manage'] }),
      row('attendance', 'Attendance', { view: ['attendance.view'], edit: ['attendance.roster'], approve: ['attendance.approve'], configure: ['attendance.settings'] }),
      row('leave', 'Leave', { view: ['leave.view'], edit: ['leave.manage'], approve: ['leave.approve'], configure: ['leave.settings'] }),
      row('hiring', 'Hiring', { view: ['hiring.view'], edit: ['hiring.manage'] }),
    ],
  },
  {
    key: 'money',
    label: 'Money',
    rows: [
      row('payroll', 'Payroll', { view: ['pay.view'], create: ['payroll.prepare'], edit: ['pay.edit'], approve: ['payroll.approve'], export: ['payroll.export'] }, ['payroll.publish']),
      row('loans', 'Loans', { view: ['loans.view'], approve: ['loans.approve'], configure: ['loans.settings'] }),
      row('petty_cash', 'Petty cash', { view: ['petty.view'], create: ['petty.record'], edit: ['petty.manage'], approve: ['petty.count'] }),
    ],
  },
  {
    key: 'chat',
    label: 'Chat',
    rows: [row('chat', 'Chat', { view: ['chat.use'], create: ['chat.groups.create'], edit: ['chat.announce'] }, ['chat.moderate'])],
  },
  {
    key: 'admin',
    label: 'Admin',
    rows: [row('company', 'Company settings', { edit: ['counties.manage'], configure: ['settings.edit', 'company.edit'] })],
  },
]

export const SENSITIVE: readonly Permission[] = ['orders.read_all', 'orders.fees', 'leads.value', 'clients.rates', 'clients.rates_edit', 'people.personal', 'people.reveal_ids']

const PLAIN: Partial<Record<Permission, { label: string; note: string }>> = {
  'orders.read_all': {
    label: 'See all orders',
    note: 'Read every order: its stages and who did them, notes, history, files and charges. Only the people on an order can change it. Fees, rates and invoices stay hidden.',
  },
}

export const permLabel = (k: Permission): string => PLAIN[k]?.label ?? PERMISSIONS[k].label

export const permNote = (k: Permission): string | undefined => PLAIN[k]?.note

export const POWERS: readonly Permission[] = [
  'roles.view',
  'roles.manage',
  'audit.view',
  'privacy.manage',
  'security.sessions',
  'security.factors',
  'security.sign_in',
  'security.support',
  'company.export',
]

const ROWS: readonly Row[] = MODULES.flatMap((m) => m.rows)
export const rowOfArea = (area: Area): Row | undefined => ROWS.find((r) => r.area === area)

const allowed = (k: Permission) => PERMISSIONS[k].scopes as readonly PermissionScope[]
const rank = (s: PermissionScope) => SCOPES.indexOf(s)

const fit = (k: Permission, sc: PermissionScope): PermissionScope => clip(k, sc) ?? allowed(k)[0] ?? 'company'

export const seePerms = (r: Row): readonly Permission[] => r.cells.view ?? []
export const actPerms = (r: Row): Permission[] => [
  ...ACTIONS.flatMap(([a]) => (a === 'view' ? [] : (r.cells[a] ?? []))),
  ...r.more,
]
export const sideOf = (a: Action): ScopeSide => (a === 'view' ? 'see' : 'act')

export function choices(r: Row, side: ScopeSide): PermissionScope[] {
  const ks = side === 'see' ? seePerms(r) : actPerms(r)
  return SCOPES.filter((s) => ks.some((k) => allowed(k).includes(s)))
}

export function heldScope(g: Grants, r: Row, side: ScopeSide): PermissionScope | undefined {
  const ks = (side === 'see' ? seePerms(r) : actPerms(r)).filter((k) => allowed(k).length > 1 && g[k])
  return ks.reduce<PermissionScope | undefined>((w, k) => {
    const s = g[k]
    return !s ? w : !w || rank(s) > rank(w) ? s : w
  }, undefined)
}

export type CellState = 'on' | 'some' | 'off'

export function cellState(g: Grants, ks: readonly Permission[]): CellState {
  const held = ks.filter((k) => g[k]).length
  return held === 0 ? 'off' : held === ks.length ? 'on' : 'some'
}

const impliedBy = (k: Permission): Permission[] =>
  (Object.keys(PERMISSIONS) as Permission[]).filter((x) => PERMISSIONS[x].implies === k)

function withImplied(g: Grants, k: Permission, sc: PermissionScope): Grants {
  const need = PERMISSIONS[k].implies as Permission | null
  if (!need || g[need]) return g
  return withImplied({ ...g, [need]: fit(need, sc) }, need, sc)
}

function without(g: Grants, k: Permission): Grants {
  const out: Grants = { ...g }
  delete out[k]
  return impliedBy(k).reduce((acc, x) => (acc[x] ? without(acc, x) : acc), out)
}

export function setPerms(g: Grants, ks: readonly Permission[], sc: PermissionScope | null): Grants {
  return ks.reduce((acc, k) => (sc ? withImplied({ ...acc, [k]: fit(k, sc) }, k, sc) : without(acc, k)), g)
}

export function setSide(g: Grants, r: Row, side: ScopeSide, sc: PermissionScope): Grants {
  const ks = (side === 'see' ? seePerms(r) : actPerms(r)).filter((k) => g[k])
  return ks.reduce<Grants>((acc, k) => ({ ...acc, [k]: fit(k, sc) }), g)
}

export interface RowSummary {
  words: string[]
  more: number
  scope: PermissionScope | undefined
}

export function summarise(g: Grants, r: Row): RowSummary | null {
  const words = ACTIONS.filter(([a]) => {
    const ks = r.cells[a]
    return ks && cellState(g, ks) !== 'off'
  }).map(([, w]) => w)
  const more = r.more.filter((k) => g[k]).length
  if (!words.length && !more) return null
  return { words, more, scope: heldScope(g, r, 'act') ?? heldScope(g, r, 'see') ?? actPerms(r).concat(seePerms(r)).map((k) => g[k]).find(Boolean) }
}

export const countHeld = (g: Grants, ks: readonly Permission[]): number => ks.filter((k) => g[k]).length

export function moduleCount(g: Grants, m: Module): [number, number] {
  const ks = m.rows.flatMap((r) => [...seePerms(r), ...actPerms(r)])
  return [countHeld(g, ks), ks.length]
}

export const SCOPE_NAME: Record<PermissionScope, string> = { own: 'Their own', department: 'Their department', company: 'Everyone' }
export const scopeShort = (s: PermissionScope): string => SCOPE_NAME[s].toLowerCase()
