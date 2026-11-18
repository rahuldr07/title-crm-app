type NavItem = [label: string, route: string, glyph: string]

export interface NavGroup {
  l: string
  t: NavItem[]
}

export const NAV: NavGroup[] = [
  {
    l: 'Production',
    t: [
      ['My work', 'mywork', '◱'],
      ['Team', 'team', '◎'],
      ['My payslips', 'mypay', '₹'],
      ['How I’m doing', 'myperf', '★'],
      ['Dashboard', 'dash', '◱'],
      ['Orders', 'orders', '☰'],
      ['Assignment', 'assign', '⇄'],
      ['Order intake', 'intake', '✉'],
      ['Commitment report', 'commitment', '✎'],
    ],
  },
  {
    l: 'Business',
    t: [
      ['Leads', 'leads', '◎'],
      ['Clients', 'clients', '◫'],
      ['Invoicing', 'billing', '$'],
    ],
  },
  {
    l: 'HRMS',
    t: [
      ['Attendance', 'attend', '◷'],
      ['Leave', 'leave', '◎'],
      ['Payroll', 'payroll', '₹'],
      ['Payslips', 'payslips', '▤'],
      ['Recruitment', 'hiring', '⊕'],
      ['Petty cash', 'petty', '◫'],
      ['Loans & advances', 'loans', '⇌'],
    ],
  },
  {
    l: 'Reference',
    t: [
      ['County coverage', 'counties', '◈'],
      ['Link monitor', 'linkcheck', '◉'],
    ],
  },
  { l: 'Insight', t: [['Reports', 'reports', '▤']] },
  {
    l: 'Configure',
    t: [
      ['Integrations', 'integ', '⚯'],
      ['Company', 'company', '⚙'],
    ],
  },
]

export const ROUTE_LABEL: Record<string, string> = Object.fromEntries(
  NAV.flatMap((g) => g.t.map((t) => [t[1], t[0]])),
)
