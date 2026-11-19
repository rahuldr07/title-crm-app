import type { lazyRouteComponent } from '@tanstack/react-router'
import type { MenuWho } from '@/domain/auth/menu'

export type Load = Parameters<typeof lazyRouteComponent>[0]

export interface Part {
  key: string
  label: string
  load: Load
  show: (who: MenuWho) => boolean
}

export type HostPath = '/counties' | '/clients' | '/payroll' | '/me/time' | '/me/pay'

const always = () => true
const part = (key: string, label: string, load: Load, show: Part['show'] = always): Part => ({ key, label, load, show })
const teamLeave = (w: MenuWho) => (w.server ? w.has('leave.request') : w.has('leave.view') || w.has('leave.approve'))
const payroll = (w: MenuWho) => (w.server ? w.has('payroll.view') : w.has('pricing'))

export const HOSTS: Readonly<Record<HostPath, { label: string; parts: readonly Part[] }>> = {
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
      part('mine', 'My time', () => import('@/features/hrms/my-time/MyTimePage'), (w) => !w.server),
      part('leave', 'Team leave', () => import('@/features/hrms/leave/LeavePage'), teamLeave),
      part('calendar', 'Leave calendar', () => import('@/features/hrms/leave/LeaveCalendarPage'), teamLeave),
    ],
  },
  '/me/pay': {
    label: 'My pay',
    parts: [
      part('payslips', 'Payslips', () => import('@/features/hrms/payslips/MyPayslipsPage'), (w) => !w.server || w.has('payslips.own')),
      part('loans', 'Loans and advances', () => import('@/features/hrms/loans/LoansPage'), (w) => !w.server || w.has('loans.request')),
    ],
  },
}

export const hostAt = (to: string): HostPath | undefined => (to in HOSTS ? (to as HostPath) : undefined)

export const partsFor = (host: HostPath, who: MenuWho): Part[] => HOSTS[host].parts.filter((p) => p.show(who))

export function partOf(host: HostPath, who: MenuWho, asked: string | undefined): Part | undefined {
  const shown = partsFor(host, who)
  return shown.find((p) => p.key === asked) ?? shown[0]
}

export function refusedPart(host: HostPath, asked: string | undefined): Part | undefined {
  const all = HOSTS[host].parts
  return all.find((p) => p.key === asked) ?? all[0]
}
