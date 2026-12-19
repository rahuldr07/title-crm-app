import type { MenuWho } from '@/domain/auth/menu'
import type { Load } from './parts'
import type { UiVariant } from '@/shared/lib/appearance'

export interface Section {
  id: string
  group: string
  label: string
  mainLabel?: string
  sub: string
  load: Load
  lacks: (who: MenuWho) => string | undefined
  server?: boolean
}

const needs =
  (...caps: string[]) =>
  (w: MenuWho) =>
    caps.find((c) => !w.has(c))
const people = needs('people')
const anyone = () => undefined

export const SECTIONS: readonly Section[] = [
  { id: 'company', group: 'Company', label: 'Company profile', sub: 'Who you are, and the clock and date format every screen uses.', load: () => import('@/features/configure/company/CompanySection'), lacks: people },
  { id: 'holidays', group: 'Company', label: 'Holidays', sub: 'Two calendars. On a US holiday no client order is due. On an India holiday the office is closed.', load: () => import('@/features/configure/company/HolidaysSection'), lacks: people },
  { id: 'setup', group: 'Company', label: 'Setup checklist', sub: 'What a new company sets up, in order. Each line opens its screen.', load: () => import('@/features/configure/onboarding/SetupSection'), lacks: people },
  { id: 'integrations', group: 'Company', label: 'Integrations', sub: 'Other services Title CRM talks to. Each one is set up once.', load: () => import('@/features/configure/integrations/IntegrationsSection'), lacks: needs('config') },
  { id: 'departments', group: 'People', label: 'Departments', sub: 'The teams work moves through. A department that checks another one is a QC of it.', load: () => import('@/features/configure/company/DepartmentsSection'), lacks: people },
  { id: 'roles', group: 'People', label: 'Roles and access', sub: 'A role decides what a person sees in the menu and what they may do. Open one to change it.', load: () => import('@/features/configure/company/RolesSection'), lacks: people },
  { id: 'attendance', group: 'People', label: 'Attendance rules and locations', mainLabel: 'Attendance rules and sites', sub: 'Shifts, what counts as late, overtime, and where a check-in counts as “in the office”.', load: () => import('@/features/hrms/attendance/AttendanceRulesSection'), lacks: needs('all', 'people') },
  { id: 'leave', group: 'People', label: 'Leave rules and types', mainLabel: 'Leave policy and kinds', sub: 'The kinds of leave, how many days each person gets, and what a request must respect.', load: () => import('@/features/hrms/leave/LeavePolicySection'), lacks: (w) => needs(w.server ? 'leave.manage' : 'people')(w) },
  { id: 'requests', group: 'People', label: 'What staff can ask for', sub: 'Turn each kind of request on or off for everyone: leave, corrections, overtime, swaps, advances, loans and claims.', load: () => import('@/features/configure/company/RequestsSection'), lacks: people },
  { id: 'workflow', group: 'Work', label: 'Workflow', sub: 'The steps every order goes through, who works each one, how long each may take and where an order can wait.', load: () => import('@/features/configure/company/WorkflowSection'), lacks: people },
  { id: 'turnaround', group: 'Work', label: 'Delivery time targets', mainLabel: 'SLA and turnaround', sub: 'What clients are promised, how that time is shared between stages, and when the clock runs.', load: () => import('@/features/configure/company/TurnaroundSection'), lacks: people },
  { id: 'assignment', group: 'Work', label: 'Assignment rules', sub: 'How a new order finds a person. Team shows the result; the rules live here.', load: () => import('@/features/production/assignment/AssignmentRulesSection'), lacks: needs('assign'), server: false },
  { id: 'qc', group: 'Work', label: 'Quality check scoring', mainLabel: 'QC scoring', sub: 'How QC rates Search and Typing. QC rates and passes the order on in one move, or sends it back with a reason.', load: () => import('@/features/insight/reports/quality/QcScoringSection'), lacks: needs('all') },
  { id: 'products', group: 'Work', label: 'Products and prices', sub: 'What you sell. A client’s agreed price is on the client page.', load: () => import('@/features/configure/company/ProductsSection'), lacks: people },
  { id: 'counties', group: 'Work', label: 'Counties and links', sub: 'The register behind Counties: the kinds of link, the nightly check and bulk import.', load: () => import('@/features/reference/counties/CountyReferenceSection'), lacks: (w) => (w.server ? needs('counties.manage')(w) : w.has('all') ? undefined : needs('config')(w)) },
  { id: 'pay', group: 'Money', label: 'Pay settings', sub: 'How a salary is split and what is taken off. Payroll uses these every month.', load: () => import('@/features/configure/company/PaySettingsSection'), lacks: (w) => needs('people', w.server ? 'payroll.view' : 'pricing')(w) },
  { id: 'loans', group: 'Money', label: 'Loan and advance policy', sub: 'The limits a request is checked against.', load: () => import('@/features/hrms/loans/LoanPolicySection'), lacks: (w) => needs(w.server ? 'loans.request' : 'people')(w) },
  { id: 'petty', group: 'Money', label: 'Petty cash', sub: 'The cash box: how much it holds, who keeps it and how often it is counted.', load: () => import('@/features/hrms/petty-cash/PettySettingsSection'), lacks: (w) => needs(w.server ? 'petty_cash.view' : 'pricing')(w) },
  { id: 'appearance', group: 'You', label: 'Appearance', sub: 'Layout, theme, text size and density are each person’s own choice. Layout follows you to every device; the rest stay on this one.', load: () => import('@/features/configure/settings/AppearanceSection'), lacks: anyone },
  { id: 'notifications', group: 'You', label: 'Notifications', sub: 'Notices about your work, in the bell and by email.', load: () => import('@/features/configure/settings/NotificationsSection'), lacks: anyone, server: true },
  { id: 'security', group: 'You', label: 'Security and company log', sub: 'Who did what, what the company keeps, and who outside the company may look.', load: () => import('@/features/auth/security/SecuritySection'), lacks: (w) => (['people', 'audit.view', 'privacy.request', 'privacy.requests.manage', 'auth.support_access.manage'].some(w.has) ? undefined : 'audit.view'), server: true },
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

export const onPath = (who: MenuWho) => (s: Section) => s.server === undefined || s.server === who.server

export const sectionLabel = (s: Pick<Section, 'label' | 'mainLabel'>, ui: UiVariant): string => (ui === 'main' ? (s.mainLabel ?? s.label) : s.label)

const inLayout = (s: Section, ui: UiVariant): Section => (ui === 'main' && s.mainLabel ? { ...s, label: s.mainLabel } : s)

export const sectionsFor = (who: MenuWho, ui: UiVariant = 'reference'): Section[] => SECTIONS.filter((s) => onPath(who)(s) && !s.lacks(who)).map((s) => inLayout(s, ui))

export function sectionOf(who: MenuWho, asked: string | undefined, ui: UiVariant = 'reference'): Section | undefined {
  const shown = sectionsFor(who, ui)
  return shown.find((s) => s.id === asked) ?? shown[0]
}
