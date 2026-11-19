import type { lazyRouteComponent } from '@tanstack/react-router'
import type { MenuWho } from '@/domain/auth/menu'

export type Load = Parameters<typeof lazyRouteComponent>[0]

export interface Part {
  key: string
  label: string
  load: Load
  show: (who: MenuWho) => boolean
}

export type HostPath = '/mywork' | '/team' | '/counties' | '/clients' | '/payroll' | '/me/time' | '/me/pay' | '/settings/$section'

const always = () => true
const part = (key: string, label: string, load: Load, show: Part['show'] = always): Part => ({ key, label, load, show })
const ownLeave = (w: MenuWho) => !w.server || w.has('leave.request')
const payroll = (w: MenuWho) => (w.server ? w.has('payroll.view') : w.has('pricing'))

export const HOSTS: Readonly<Record<HostPath, { label: string; parts: readonly Part[] }>> = {
  '/mywork': {
    label: 'My work',
    parts: [
      part('work', 'My work', () => import('@/features/production/my-work/MyWorkPage')),
      part('doing', 'How I’m doing', () => import('@/features/production/my-performance/MyPerformancePage'), (w) => w.queue),
    ],
  },
  '/team': {
    label: 'Team',
    parts: [
      part('desk', 'Team', () => import('@/features/production/assignment/TeamPage'), (w) => w.server || !w.has('assign')),
      part('assign', 'Assignment', () => import('@/features/production/assignment/AssignmentPage'), (w) => w.has('assign')),
    ],
  },
  '/counties': {
    label: 'Counties',
    parts: [
      part('list', 'Counties', () => import('@/features/reference/counties/CountiesPage')),
      part('links', 'Link health', () => import('@/features/reference/link-monitor/LinkMonitorPage')),
    ],
  },
  '/clients': {
    label: 'Clients',
    parts: [
      part('list', 'Clients', () => import('@/features/business/clients/ClientsPage'), (w) => w.has('pricing')),
      part('prospects', 'Prospects', () => import('@/features/business/leads/LeadsPage'), (w) => w.has('pricing') && (!w.server || w.has('leads.view'))),
    ],
  },
  '/payroll': {
    label: 'Payroll',
    parts: [
      part('run', 'Payroll', () => import('@/features/hrms/payroll/PayrollPage'), payroll),
      part('payslips', 'Payslips', () => import('@/features/hrms/payslips/PayslipsPage'), payroll),
    ],
  },
  '/me/time': {
    label: 'My time',
    parts: [
      part('time', 'Attendance', () => import('@/features/hrms/attendance/MyAttendance').then((m) => ({ default: m.MyAttendance })), (w) => !w.server),
      part('leave', 'Leave', () => import('@/features/hrms/leave/LeavePage'), ownLeave),
      part('calendar', 'Leave calendar', () => import('@/features/hrms/leave/LeaveCalendarPage'), ownLeave),
    ],
  },
  '/me/pay': {
    label: 'My pay',
    parts: [
      part('payslips', 'Payslips', () => import('@/features/hrms/payslips/MyPayslipsPage'), (w) => !w.server || w.has('payslips.own')),
      part('loans', 'Loans and advances', () => import('@/features/hrms/loans/LoansPage'), (w) => !w.server || w.has('loans.request')),
    ],
  },
  '/settings/$section': {
    label: 'Settings',
    parts: [
      part('company', 'Company', () => import('@/features/configure/company/CompanyPage'), (w) => w.has('people')),
      part('integrations', 'Integrations', () => import('@/features/configure/integrations/IntegrationsPage'), (w) => w.has('config')),
      part('setup', 'Setup checklist', () => import('@/features/configure/onboarding/OnboardingPage'), (w) => w.has('people')),
    ],
  },
}

export const hostAt = (to: string): HostPath | undefined => (to === '/settings' ? '/settings/$section' : to in HOSTS ? (to as HostPath) : undefined)

export const partsFor = (host: HostPath, who: MenuWho): Part[] => HOSTS[host].parts.filter((p) => p.show(who))

export function partOf(host: HostPath, who: MenuWho, asked: string | undefined): Part | undefined {
  const shown = partsFor(host, who)
  return shown.find((p) => p.key === asked) ?? shown[0]
}

export function refusedPart(host: HostPath, asked: string | undefined): Part | undefined {
  const all = HOSTS[host].parts
  return all.find((p) => p.key === asked) ?? all[0]
}
