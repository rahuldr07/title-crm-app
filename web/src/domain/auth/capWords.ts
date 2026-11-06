import { companyStore } from '@/domain/company/companyStore'
import { PERMISSIONS } from './registry'

const WORDS: Record<string, string> = {
  'orders.view': 'see orders',
  'orders.create': 'create orders',
  'orders.move': 'move any order between stages',
  'orders.move.own': 'move their own orders between stages',
  'orders.cancel': 'cancel orders',
  'orders.reopen': 'reopen orders',
  'assign.view': 'see who has which work',
  'invoices.view': 'see invoices',
  'invoices.manage': 'manage invoices',
  'payments.record': 'record payments',
  'rates.view': 'see client rates',
  'rates.manage': 'change client rates',
  'clients.view': 'see clients',
  'clients.manage': 'manage clients',
  'leads.view': 'see leads',
  'leads.manage': 'manage leads',
  'people.view': 'see staff records',
  'people.manage': 'manage staff records',
  'people.pay.view': 'see staff pay',
  'people.pay.manage': 'change staff pay',
  'departments.view': 'see departments',
  'departments.manage': 'manage departments',
  'permissions.view': 'see roles and permissions',
  'permissions.manage': 'change roles and permissions',
  'auth.accounts.invite': 'invite people to sign in',
  'company.view': 'see the company profile',
  'company.manage': 'change the company profile',
  'settings.workflow.view': 'see the workflow settings',
  'settings.workflow.manage': 'change the workflow settings',
  'counties.manage': 'change county records',
  'quality.view': 'see team quality',
  'quality.own': 'see their own ratings',
  'quality.rate': 'rate any stage',
  'quality.rate.own': 'rate the stages they check',
  'dashboard.view': 'see the dashboard',
  'attendance.view': 'see attendance',
  'attendance.punch': 'clock in and out',
  'attendance.manage': 'manage attendance',
  'attendance.approve_swaps': 'approve shift swaps',
  'attendance.approve_overtime': 'approve overtime',
  'attendance.approve_corrections': 'approve attendance corrections',
  'leave.view': 'see everyone’s leave',
  'leave.request': 'request leave',
  'leave.approve': 'approve leave',
  'leave.manage': 'manage leave',
  'loans.view': 'see everyone’s loans',
  'loans.request': 'request a loan',
  'loans.approve': 'approve loans',
  'loans.manage': 'manage loans',
  'payroll.view': 'see payroll',
  'payroll.manage': 'run payroll',
  'payroll.approve': 'approve payroll',
  'payroll.publish': 'publish payslips',
  'payslips.own': 'see their own payslips',
  'petty_cash.view': 'see petty cash',
  'petty_cash.record': 'record petty cash',
  'petty_cash.count': 'count petty cash',
  'petty_cash.manage': 'manage petty cash',
  'recruitment.view': 'see the hiring board',
  'recruitment.manage': 'manage the hiring board',
}

const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1)

export function capWords(key: string): string {
  const named = companyStore.get().perms.find((p) => p.k === key)?.n
  const listed = (PERMISSIONS as Record<string, { label: string } | undefined>)[key]?.label
  return named ? lower(named) : (WORDS[key] ?? (listed ? lower(listed) : key.replace(/[._]/g, ' ')))
}

export const ASK_ADMIN = 'Ask a company admin for access.'

export const denied = (doing: string, key: string, lacking: string): string =>
  `${doing} needs permission to ${capWords(key)}, and ${lacking}. ${ASK_ADMIN}`

export const deniedByServer = (doing: string, key: string): string => denied(doing, key, 'the server has not given it to your account')
