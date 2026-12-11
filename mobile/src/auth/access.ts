import type { IconName } from '@/ui/kit'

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

type Has = (k: string) => boolean

const any = (has: Has, ...keys: string[]) => keys.some(has)

export const SHOW: Record<string, (has: Has) => boolean> = {
  '/dash': (has) => has('all'),
  '/mywork': (has) => has('own'),
  '/orders': () => true,
  '/team': (has) => has('assign') || has('qc'),
  '/approvals': (has) => any(has, 'leave.approve', 'attendance.approve', 'loans.approve'),
  '/counties': (has) => !has('all') || (has('assign') && !has('people')),
  '/clients': (has) => has('pricing') && has('clients.view'),
  '/billing': (has) => has('pricing') && has('invoices.view'),
  '/people': (has) => has('people'),
  '/time': (has) => has('all') && (has('people') || has('assign')),
  '/payroll': (has) => has('pricing') && any(has, 'pay.view', 'payroll.view'),
  '/hiring': (has) => has('people') && any(has, 'hiring.view', 'recruitment.view'),
  '/petty': (has) => has('pricing') && any(has, 'petty.view', 'petty_cash.view'),
  '/reports': (has) => has('all'),
  '/settings': () => true,
  '/me/time': (has) => has('leave.request'),
  '/me/pay': (has) => has('payslips.own'),
}

export type MoreItem = { label: string; to: string; icon: IconName; route?: string }

export const MORE: readonly { group: string; items: MoreItem[] }[] = [
  {
    group: 'Work',
    items: [
      { label: 'Team', to: '/team', icon: 'people-outline' },
      { label: 'Approvals', to: '/approvals', icon: 'checkmark-done-outline' },
      { label: 'Counties', to: '/counties', icon: 'map-outline' },
    ],
  },
  {
    group: 'Business',
    items: [
      { label: 'Clients', to: '/clients', icon: 'briefcase-outline' },
      { label: 'Billing', to: '/billing', icon: 'receipt-outline' },
    ],
  },
  {
    group: 'People',
    items: [
      { label: 'People', to: '/people', icon: 'person-outline' },
      { label: 'Team time', to: '/time', icon: 'time-outline' },
      { label: 'Payroll', to: '/payroll', icon: 'wallet-outline' },
      { label: 'Hiring', to: '/hiring', icon: 'person-add-outline' },
    ],
  },
  {
    group: 'Office',
    items: [
      { label: 'Petty cash', to: '/petty', icon: 'cash-outline' },
      { label: 'Reports', to: '/reports', icon: 'bar-chart-outline' },
    ],
  },
  {
    group: 'Me',
    items: [{ label: 'My pay', to: '/me/pay', icon: 'card-outline', route: '/more/pay' }],
  },
]

export const moreFor = (has: Has) => MORE.map((g) => ({ group: g.group, items: g.items.filter((i) => SHOW[i.to]?.(has)) })).filter((g) => g.items.length > 0)

export const isLead = (has: Has) => has('all')
