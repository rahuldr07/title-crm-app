import { accountWho, homeOf } from './menu'
import { visitable } from './permissions'

const DERIVED: Readonly<Record<string, readonly string[]>> = {
  all: ['orders.view.all'],
  assign: ['assign.view'],
  'attendance.approve': ['attendance.approve_corrections', 'attendance.approve_overtime', 'attendance.approve_swaps'],
  qc: ['quality.rate', 'quality.rate.own'],
  config: ['settings.workflow.manage', 'company.manage'],
  people: ['permissions.manage', 'people.manage'],
  export: ['company.manage'],
}

const RUNS_ORDERS = ['orders.move', 'dashboard.view']

export function capabilitiesFor(held: readonly string[]): string[] {
  const derived = Object.entries(DERIVED)
    .filter(([need, from]) => from.some((k) => held.includes(k)) && (need !== 'all' || RUNS_ORDERS.some((k) => held.includes(k))))
    .map(([need]) => need)
  return [...new Set([...held, 'own', ...derived])]
}

export type RoleKind = 'admin' | 'lead' | 'staff'

export function roleKindFor(capabilities: readonly string[]): RoleKind {
  if (capabilities.includes('people')) return 'admin'
  if (capabilities.includes('all')) return 'lead'
  return 'staff'
}

const LABEL: Record<RoleKind, string> = { admin: 'Company admin', lead: 'Lead', staff: 'Staff' }

export const roleLabelFor = (capabilities: readonly string[]): string => LABEL[roleKindFor(capabilities)]

export const routeOf = (path: string): string => path.split(/[?#]/)[0]?.split('/').filter(Boolean)[0] ?? ''

export function landingFor(capabilities: readonly string[], next: string | undefined): string {
  const wanted = next ? routeOf(next) : ''
  if (next && wanted && visitable((k) => capabilities.includes(k), wanted)) return next
  return homeOf(accountWho((k) => capabilities.includes(k)))
}
