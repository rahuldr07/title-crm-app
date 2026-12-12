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
  '/inbox': (has) => has('intake.view'),
  '/chat': (has) => has('chat.use'),
  '/approvals': (has) => any(has, 'leave.approve', 'attendance.approve', 'loans.approve'),
  '/counties': (has) => (!has('all') && has('orders.work')) || (has('assign') && !has('people')),
  '/clients': (has) => has('clients.view'),
  '/billing': (has) => has('invoices.view'),
  '/people': (has) => has('people'),
  '/time': (has) => has('attendance.view'),
  '/payroll': (has) => has('payroll.view'),
  '/hiring': (has) => has('recruitment.view'),
  '/petty': (has) => has('petty_cash.view'),
  '/reports': (has) => has('reports.view'),
  '/notifications': () => true,
  '/settings': () => true,
  '/me/time': (has) => has('leave.request'),
  '/me/pay': (has) => has('payslips.own'),
  '/me/clock': (has) => has('all') && has('leave.request'),
  '/audit': (has) => has('audit.view'),
}

export type MoreItem = { label: string; to: string; icon: IconName; route: string }

export const MORE: readonly { group: string; items: MoreItem[] }[] = [
  {
    group: 'Work',
    items: [
      { label: 'Team', to: '/team', icon: 'git-network-outline', route: '/more/team' },
      { label: 'Inbox', to: '/inbox', icon: 'mail-outline', route: '/orders/inbox' },
      { label: 'Counties', to: '/counties', icon: 'map-outline', route: '/more/counties' },
    ],
  },
  {
    group: 'Business',
    items: [
      { label: 'Clients', to: '/clients', icon: 'briefcase-outline', route: '/more/clients' },
      { label: 'Billing', to: '/billing', icon: 'receipt-outline', route: '/more/billing' },
    ],
  },
  {
    group: 'People',
    items: [
      { label: 'Team time', to: '/time', icon: 'time-outline', route: '/more/team-time' },
      { label: 'Payroll', to: '/payroll', icon: 'wallet-outline', route: '/more/payroll' },
      { label: 'Hiring', to: '/hiring', icon: 'person-add-outline', route: '/more/hiring' },
    ],
  },
  {
    group: 'Office',
    items: [
      { label: 'Petty cash', to: '/petty', icon: 'cash-outline', route: '/more/petty' },
      { label: 'Reports', to: '/reports', icon: 'bar-chart-outline', route: '/more/reports' },
    ],
  },
  {
    group: 'Security',
    items: [{ label: 'Sign-in activity', to: '/audit', icon: 'shield-checkmark-outline', route: '/more/sign-ins' }],
  },
  {
    group: 'Me',
    items: [
      { label: 'My time and leave', to: '/me/clock', icon: 'time-outline', route: '/time' },
      { label: 'My pay', to: '/me/pay', icon: 'card-outline', route: '/more/pay' },
      { label: 'Notifications', to: '/notifications', icon: 'notifications-outline', route: '/more/notifications' },
    ],
  },
]

export const ROLE_TITLE: Record<RoleKind, string> = { admin: 'Admin', manager: 'Manager', hr: 'HR', staff: 'Staff' }

export const moreFor = (has: Has) => MORE.map((g) => ({ group: g.group, items: g.items.filter((i) => SHOW[i.to]?.(has)) })).filter((g) => g.items.length > 0)

export const isLead = (has: Has) => has('all')

export type RoleKind = 'admin' | 'manager' | 'hr' | 'staff'

export function roleKind(has: Has): RoleKind {
  if (has('all') && (has('roles.manage') || has('audit.view'))) return 'admin'
  if (has('all')) return 'manager'
  if (has('people.view') && has('attendance.view')) return 'hr'
  return 'staff'
}

export type TabName = 'home' | 'orders' | 'chat' | 'people' | 'approvals' | 'time' | 'more'

export const TABS: Record<RoleKind, TabName[]> = {
  admin: ['home', 'orders', 'chat', 'people', 'approvals', 'more'],
  manager: ['home', 'orders', 'chat', 'people', 'approvals', 'more'],
  hr: ['home', 'chat', 'people', 'approvals', 'time', 'more'],
  staff: ['home', 'orders', 'chat', 'time', 'more'],
}

export const HOME_LABEL: Record<RoleKind, string> = { admin: 'Overview', manager: 'Overview', hr: 'Today', staff: 'My work' }

export const PEOPLE_LABEL: Record<RoleKind, string> = { admin: 'People', manager: 'Team', hr: 'People', staff: 'People' }

export const canApprove = (has: Has) => ({ leave: has('leave.approve'), attendance: has('attendance.approve') })

export const seesPeople = (has: Has) => has('people.view') || has('attendance.view')

export const seesSignIns = (has: Has) => has('audit.view')

export const seesPersonal = (has: Has) => has('people.personal')

export type MenuItem = { label: string; icon: IconName; route: string; badge?: 'inbox' | 'chat' | 'approvals' }

export function menuFor(has: Has): { group: string; items: MenuItem[] }[] {
  const kind = roleKind(has)
  const tab = (t: TabName) => TABS[kind].includes(t)
  const pick = (to: string, item: MenuItem, also = true) => (also && (SHOW[to]?.(has) ?? false) ? [item] : [])
  const more = (label: string) => MORE.flatMap((g) => g.items).filter((i) => i.label === label && SHOW[i.to]?.(has)).map((i): MenuItem => ({ label: i.label, icon: i.icon, route: i.route }))
  const groups = [
    {
      group: '',
      items: [
        { label: HOME_LABEL[kind], icon: 'home-outline' as IconName, route: '/home' },
        ...pick('/orders', { label: 'Orders', icon: 'file-tray-full-outline', route: '/orders' }, tab('orders')),
        ...pick('/inbox', { label: 'Inbox', icon: 'mail-outline', route: '/orders/inbox', badge: 'inbox' }),
        ...pick('/team', { label: 'Team', icon: 'git-network-outline', route: '/more/team' }),
        ...pick('/chat', { label: 'Chat', icon: 'chatbubbles-outline', route: '/chat', badge: 'chat' }, tab('chat')),
        ...pick('/approvals', { label: 'Approvals', icon: 'checkmark-circle-outline', route: '/approvals', badge: 'approvals' }, tab('approvals')),
        ...more('Counties'),
      ],
    },
    { group: 'Business', items: [...more('Clients'), ...more('Billing')] },
    {
      group: 'People',
      items: [...pick('/people', { label: PEOPLE_LABEL[kind], icon: 'people-outline', route: '/people' }, tab('people')), ...more('Team time'), ...more('Payroll'), ...more('Hiring')],
    },
    { group: 'Office', items: [...more('Petty cash'), ...more('Reports'), ...more('Sign-in activity')] },
    {
      group: 'Me',
      items: [
        ...(tab('time') || has('leave.request') ? [{ label: 'My time and leave', icon: 'time-outline' as IconName, route: '/time' }] : []),
        ...more('My pay'),
        ...more('Notifications'),
        { label: 'Settings', icon: 'settings-outline' as IconName, route: '/more' },
      ],
    },
  ]
  return groups.filter((g) => g.items.length > 0)
}
