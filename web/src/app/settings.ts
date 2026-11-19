import type { MenuWho } from '@/domain/auth/menu'
import type { SettingsGroup } from '@/shared/ui/SettingsLayout'
import type { Load } from './parts'

export interface Section {
  id: string
  group: string
  label: string
  sub: string
  load: Load
  show: (who: MenuWho) => boolean
}

const people = (w: MenuWho) => w.has('people')

export const SECTIONS: readonly Section[] = [
  { id: 'company', group: 'Company', label: 'Company profile', sub: 'Who you are, and the clock and date format every screen uses.', load: () => import('@/features/configure/company/CompanySection'), show: people },
  { id: 'holidays', group: 'Company', label: 'Holidays', sub: 'Two calendars. On a US holiday no client order is due. On an India holiday the office is closed.', load: () => import('@/features/configure/company/HolidaysSection'), show: people },
  { id: 'setup', group: 'Company', label: 'Setup checklist', sub: 'What a new company sets up, in order. Each line opens its screen.', load: () => import('@/features/configure/onboarding/SetupSection'), show: people },
  { id: 'departments', group: 'People and access', label: 'Departments', sub: 'The teams work moves through. A department that checks another one is a QC of it.', load: () => import('@/features/configure/company/DepartmentsSection'), show: people },
  { id: 'roles', group: 'People and access', label: 'Roles and access', sub: 'A role decides what a person sees in the menu and what they may do. Open one to change it.', load: () => import('@/features/configure/company/RolesSection'), show: people },
  { id: 'workflow', group: 'Production', label: 'Workflow', sub: 'The stages an order moves through and the waits it can sit in. The names here are the names on every screen.', load: () => import('@/features/configure/company/WorkflowSection'), show: people },
  { id: 'turnaround', group: 'Production', label: 'SLA and turnaround', sub: 'What clients are promised, how that time is shared between stages, and when the clock runs.', load: () => import('@/features/configure/company/TurnaroundSection'), show: people },
  { id: 'assignment', group: 'Production', label: 'Assignment rules', sub: 'How a new order finds a person. Team shows the result; the rules live here.', load: () => import('@/features/production/assignment/AssignmentRulesSection'), show: (w) => w.has('assign') && !w.server },
  { id: 'qc', group: 'Production', label: 'QC scoring', sub: 'How QC rates Search and Typing. A rating is saved on its own; passing the order on is a separate button.', load: () => import('@/features/insight/reports/quality/QcScoringSection'), show: (w) => w.has('all') },
  { id: 'attendance', group: 'Time and leave', label: 'Attendance rules and sites', sub: 'Shifts, what counts as late, overtime, and where a check-in counts as “in the office”.', load: () => import('@/features/hrms/attendance/AttendanceRulesSection'), show: (w) => w.has('all') && people(w) },
  { id: 'leave', group: 'Time and leave', label: 'Leave policy and kinds', sub: 'The kinds of leave, how many days each person gets, and what a request must respect.', load: () => import('@/features/hrms/leave/LeavePolicySection'), show: (w) => w.has(w.server ? 'leave.manage' : 'people') },
  { id: 'pay', group: 'Pay', label: 'Pay settings', sub: 'How a salary is split and what is taken off. Payroll uses these every month.', load: () => import('@/features/configure/company/PaySettingsSection'), show: (w) => people(w) && w.has(w.server ? 'payroll.view' : 'pricing') },
  { id: 'loans', group: 'Pay', label: 'Loan and advance policy', sub: 'The limits a request is checked against.', load: () => import('@/features/hrms/loans/LoanPolicySection'), show: (w) => w.has(w.server ? 'loans.request' : 'people') },
  { id: 'petty', group: 'Pay', label: 'Petty cash', sub: 'The cash box: how much it holds, who keeps it and how often it is counted.', load: () => import('@/features/hrms/petty-cash/PettySettingsSection'), show: (w) => w.has(w.server ? 'petty_cash.view' : 'pricing') },
  { id: 'products', group: 'Business', label: 'Products and prices', sub: 'What you sell. A client’s agreed price is on the client page.', load: () => import('@/features/configure/company/ProductsSection'), show: people },
  { id: 'counties', group: 'Reference', label: 'Counties and links', sub: 'The register behind Counties: the kinds of link, the nightly check and bulk import.', load: () => import('@/features/reference/counties/CountyReferenceSection'), show: (w) => (w.server ? w.has('counties.manage') : w.has('all') || w.has('config')) },
  { id: 'integrations', group: 'Connections', label: 'Integrations', sub: 'Other services Title CRM talks to. Each one is set up once.', load: () => import('@/features/configure/integrations/IntegrationsSection'), show: (w) => w.has('config') },
  { id: 'security', group: 'Security', label: 'Security and company log', sub: 'Who did what, what the company keeps, and who outside the company may look.', load: () => import('@/features/auth/security/SecuritySection'), show: (w) => w.server && ['people', 'audit.view', 'privacy.request', 'privacy.requests.manage', 'auth.support_access.manage'].some(w.has) },
  { id: 'appearance', group: 'You', label: 'Appearance', sub: 'Theme, text size and density are each person’s own choice, kept on their device.', load: () => import('@/features/configure/settings/AppearanceSection'), show: () => true },
  { id: 'notifications', group: 'You', label: 'Notifications', sub: 'Notices about your work, in the bell and by email.', load: () => import('@/features/configure/settings/NotificationsSection'), show: () => true },
]

const COMPANY_TABS: Record<string, string> = {
  Clients: 'products',
  Departments: 'departments',
  Roles: 'roles',
  Workflow: 'workflow',
  'Turnaround & SLA': 'turnaround',
  Payroll: 'pay',
}

export const companyTab = (tab: unknown): string | undefined => (typeof tab === 'string' ? COMPANY_TABS[tab] : undefined)

export const sectionsFor = (who: MenuWho): Section[] => SECTIONS.filter((s) => s.show(who))

export function sectionOf(who: MenuWho, asked: string | undefined): Section | undefined {
  const shown = sectionsFor(who)
  return shown.find((s) => s.id === asked) ?? shown[0]
}

export function groupsOf(shown: readonly Section[]): SettingsGroup[] {
  const groups: { label: string; items: Section[] }[] = []
  for (const s of shown) {
    const group = groups.find((g) => g.label === s.group)
    if (group) group.items.push(s)
    else groups.push({ label: s.group, items: [s] })
  }
  return groups
}
