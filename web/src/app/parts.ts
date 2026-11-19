import type { lazyRouteComponent } from '@tanstack/react-router'
import type { MenuWho } from '@/domain/auth/menu'

export type Load = Parameters<typeof lazyRouteComponent>[0]

export interface Part {
  key: string
  label: string
  load: Load
  show: (who: MenuWho) => boolean
  cap: (who: MenuWho) => string
}

export type HostPath = '/payroll' | '/me/time' | '/me/pay'

type Gate = Pick<Part, 'show' | 'cap'>

const always: Gate = { show: () => true, cap: () => '' }
const part = (key: string, label: string, load: Load, gate: Gate = always): Part => ({ key, label, load, ...gate })
const teamLeave: Gate = { show: (w) => (w.server ? w.has('leave.request') : w.has('leave.view') || w.has('leave.approve')), cap: (w) => (w.server ? 'leave.request' : 'leave.view') }
const payroll: Gate = { show: (w) => w.has(w.server ? 'payroll.view' : 'pricing'), cap: (w) => (w.server ? 'payroll.view' : 'pricing') }
const allLoans: Gate = { show: (w) => (w.server ? w.has('loans.view') || w.has('loans.approve') : w.has('pricing')), cap: (w) => (w.server ? 'loans.view' : 'pricing') }

export const HOSTS: Readonly<Record<HostPath, { label: string; parts: readonly Part[] }>> = {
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
      part('mine', 'My time', () => import('@/features/hrms/my-time/MyTimePage')),
      part('stats', 'Stats', () => import('@/features/hrms/my-time/MyStatsPage')),
      part('leave', 'Team leave', () => import('@/features/hrms/leave/LeavePage'), teamLeave),
      part('calendar', 'Leave calendar', () => import('@/features/hrms/leave/LeaveCalendarPage'), teamLeave),
    ],
  },
  '/me/pay': {
    label: 'My pay',
    parts: [
      part('mine', 'My pay', () => import('@/features/hrms/my-pay/MyPayPage')),
      part('loans', 'All loans', () => import('@/features/hrms/loans/LoansPage'), allLoans),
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
