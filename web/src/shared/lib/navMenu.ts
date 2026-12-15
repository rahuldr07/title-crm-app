export interface NavItem {
  label: string
  to: string
}

export interface NavGroup {
  l: string
  t: NavItem[]
}

const item = (label: string, to: string): NavItem => ({ label, to })

export const MENU: readonly NavGroup[] = [
  {
    l: '',
    t: [
      item('Overview', '/dash'),
      item('My work', '/mywork'),
      item('Orders', '/orders'),
      item('Team', '/team'),
      item('Approvals', '/approvals'),
      item('Counties', '/counties'),
    ],
  },
  { l: 'Business', t: [item('Clients', '/clients'), item('Billing', '/billing')] },
  {
    l: 'People',
    t: [item('People', '/people'), item('Performance', '/performance'), item('Team time', '/time'), item('Payroll', '/payroll'), item('Hiring', '/hiring')],
  },
  { l: 'Office', t: [item('Petty cash', '/petty'), item('Reports', '/reports')] },
  { l: '', t: [item('Settings', '/settings')] },
  { l: 'Me', t: [item('My time', '/me/time'), item('My pay', '/me/pay')] },
]

export function itemAt(pathname: string): NavItem | undefined {
  return MENU.flatMap((g) => g.t)
    .filter((t) => pathname === t.to || pathname.startsWith(`${t.to}/`))
    .sort((a, b) => b.to.length - a.to.length)[0]
}

export type PageShape = 'list' | 'detail' | 'dashboard' | 'settings'

const SHAPE: Record<string, PageShape> = {
  dash: 'dashboard',
  mywork: 'dashboard',
  myperf: 'dashboard',
  team: 'dashboard',
  performance: 'dashboard',
  time: 'dashboard',
  settings: 'settings',
}

const DETAIL = new Set(['orders', 'people', 'clients', 'leads', 'billing'])

export function shapeAt(pathname: string): PageShape {
  const [top = '', second] = pathname.split('/').filter(Boolean)
  if (DETAIL.has(top) && second && second !== 'new') return 'detail'
  return SHAPE[top] ?? 'list'
}
