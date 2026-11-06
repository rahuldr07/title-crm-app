import { AREAS, PERMISSIONS, type Permission, type PermissionScope } from './registry'

export type Level = 'none' | 'view' | 'work' | 'manage' | 'settings'
export type Area = keyof typeof AREAS
export type Grants = Partial<Record<Permission, PermissionScope>>
export interface AreaRow {
  lv: Level
  sc: PermissionScope
  custom: boolean
}

const LEVELS: readonly Level[] = ['none', 'view', 'work', 'manage', 'settings']
export const SCOPES: readonly PermissionScope[] = ['own', 'department', 'company']
export const AREA_KEYS = Object.keys(AREAS) as Area[]
const KEYS = Object.keys(PERMISSIONS) as Permission[]

const rank = (s: PermissionScope) => SCOPES.indexOf(s)
export const widest = (a: PermissionScope | undefined, b: PermissionScope | undefined): PermissionScope | undefined =>
  a === undefined ? b : b === undefined ? a : rank(a) >= rank(b) ? a : b

export const isPermission = (k: string): k is Permission => k in PERMISSIONS
export const inArea = (area: Area): Permission[] => KEYS.filter((k) => PERMISSIONS[k].area === area)
export const switchesOf = (area: Area): Permission[] => inArea(area).filter((k) => PERMISSIONS[k].level === 'switch')
export const levelsOf = (area: Area): Level[] =>
  LEVELS.filter((lv) => lv === 'none' || inArea(area).some((k) => PERMISSIONS[k].level === lv))

export function clip(k: Permission, sc: PermissionScope): PermissionScope | undefined {
  const allowed = PERMISSIONS[k].scopes as readonly PermissionScope[]
  return [...allowed].reverse().find((s) => rank(s) <= rank(sc))
}

export function expandRow(area: Area, lv: Level, sc: PermissionScope): Grants {
  const top = LEVELS.indexOf(lv)
  const out: Grants = {}
  for (const k of inArea(area)) {
    const at = LEVELS.indexOf(PERMISSIONS[k].level as Level)
    if (at < 1 || at > top) continue
    const s = clip(k, sc)
    if (s) out[k] = s
  }
  return out
}

const same = (a: Grants, b: Grants, keys: readonly Permission[]) => keys.every((k) => a[k] === b[k])

export function rowOf(g: Grants, area: Area): AreaRow {
  const levelled = inArea(area).filter((k) => PERMISSIONS[k].level !== 'switch')
  const held = levelled.filter((k) => g[k])
  if (!held.length) return { lv: 'none', sc: 'company', custom: false }
  const lv = LEVELS[Math.max(...held.map((k) => LEVELS.indexOf(PERMISSIONS[k].level as Level)))] ?? 'none'
  const sc = held.reduce<PermissionScope | undefined>((s, k) => widest(s, g[k]), undefined) ?? 'company'
  return { lv, sc, custom: !same(g, expandRow(area, lv, sc), levelled) }
}

export function setRow(g: Grants, area: Area, lv: Level, sc: PermissionScope): Grants {
  const out: Grants = { ...g }
  for (const k of inArea(area)) if (PERMISSIONS[k].level !== 'switch') delete out[k]
  return { ...out, ...expandRow(area, lv, sc) }
}

export function setOne(g: Grants, k: Permission, sc: PermissionScope | null): Grants {
  const out: Grants = { ...g }
  if (sc) out[k] = sc
  else delete out[k]
  return out
}

export const OWNER_GRANTS: Grants = Object.fromEntries(
  KEYS.map((k) => [k, [...(PERMISSIONS[k].scopes as readonly PermissionScope[])].pop()]),
)

const MONEY: readonly Permission[] = ['orders.fees', 'invoices.view', 'clients.rates', 'pay.view', 'petty.view', 'loans.view', 'leads.value']

const SEED_CAPS: Readonly<Record<string, (g: Grants) => boolean>> = {
  own: (g) => !!g['orders.view'],
  all: (g) => g['orders.view'] === 'department' || g['orders.view'] === 'company',
  assign: (g) => !!g['assign.manage'],
  pricing: (g) => MONEY.some((k) => g[k]),
  qc: (g) => !!g['quality.rate'],
  config: (g) => !!g['settings.edit'],
  people: (g) => !!g['people.manage'],
  export: (g) => !!g['company.export'],
}

export const seedCaps = (g: Grants): string[] => Object.keys(SEED_CAPS).filter((c) => SEED_CAPS[c]?.(g))

export function beyondHeld(held: Grants, was: Grants, next: Grants): Permission | null {
  for (const k of KEYS) {
    if (was[k] === next[k]) continue
    const need = widest(was[k], next[k])
    const mine = held[k]
    if (need && (!mine || rank(mine) < rank(need))) return k
  }
  return null
}

const SCOPE_WORD: Record<PermissionScope, string> = { own: 'their own', department: 'department', company: 'company' }
export const scopeWord = (s: PermissionScope): string => SCOPE_WORD[s]

export const sentences = (g: Grants): string[] =>
  KEYS.filter((k) => g[k]).map((k) => `${PERMISSIONS[k].label} (${scopeWord(g[k] as PermissionScope)})`)

const LV: Record<string, Level> = { V: 'view', W: 'work', M: 'manage', St: 'settings' }
const SC: Record<string, PermissionScope> = { O: 'own', D: 'department', C: 'company' }

function build(rows: string, switches = ''): Grants {
  let g: Grants = {}
  for (const part of rows.split(' ').filter(Boolean)) {
    const [area, lv, sc] = part.split(':')
    g = setRow(g, area as Area, LV[lv ?? ''] ?? 'none', SC[sc ?? ''] ?? 'company')
  }
  for (const part of switches.split(' ').filter(Boolean)) {
    const [k, sc] = part.split(':') as [Permission, string | undefined]
    const s = sc ? SC[sc] : [...(PERMISSIONS[k].scopes as readonly PermissionScope[])].pop()
    if (s) g = setOne(g, k, s)
  }
  return g
}

const ACCESS = 'roles.view roles.manage audit.view security.sessions security.factors security.sign_in security.support privacy.manage'

export interface Template {
  key: string
  n: string
  desc: string
  g: Grants
}

export const TEMPLATES: readonly Template[] = [
  { key: 'admin', n: 'Admin', desc: 'Runs the system, holds no money', g: build('orders:M:C quality:St:C assignment:St:C reports:V:C leads:W:C clients:M:C attendance:V:C leave:V:C hiring:V:C people:St:C company:St:C', `orders.export:C reports.export:C ${ACCESS}`) },
  { key: 'ops', n: 'Ops manager', desc: 'Runs production across departments', g: build('orders:M:C quality:St:C assignment:St:C reports:V:C clients:V:C attendance:M:C leave:W:C people:V:C company:St:C', 'orders.export:C reports.export:C') },
  { key: 'lead', n: 'Team lead', desc: 'Runs a department and gives the work out', g: build('orders:M:D quality:W:D assignment:M:D reports:V:D attendance:M:D leave:W:D hiring:V:D people:V:D', 'orders.export:D') },
  { key: 'processor', n: 'Processor', desc: 'Works the orders assigned to them', g: build('orders:W:O quality:W:O') },
  { key: 'qc', n: 'QC', desc: 'Checks and rates stages', g: { ...build('orders:W:O quality:W:O'), 'quality.view': 'department' } },
  { key: 'sales', n: 'Sales', desc: 'Wins clients and keeps the leads', g: build('orders:V:C leads:W:O clients:V:C', 'leads.value:O clients.rates') },
  { key: 'accounts', n: 'Accounts', desc: 'Invoices, payments, rates and petty cash', g: build('orders:V:C reports:V:C leads:V:C clients:M:C invoices:M:C petty_cash:M:C', 'orders.fees:C orders.export:C reports.export:C leads.value:C leads.export:C clients.rates clients.rates_edit invoices.export') },
  { key: 'hr', n: 'HR', desc: 'People, attendance, leave and payroll', g: build('attendance:St:C leave:St:C payroll:M:C loans:St:C hiring:M:C people:St:C', 'payroll.export people.personal:C people.reveal_ids roles.view privacy.manage') },
]
