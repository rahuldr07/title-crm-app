export const PAYROLL_TABS = ['This month', 'Register', 'Cost and filings', 'People leaving'] as const

export type PayrollTab = (typeof PAYROLL_TABS)[number]

const OLD: Record<string, PayrollTab> = { 'The run': 'This month', 'Cost and statutory': 'Cost and filings', Leavers: 'People leaving' }

export const payrollTab = (param: string | undefined): PayrollTab => PAYROLL_TABS.find((t) => t === param) ?? (param ? OLD[param] : undefined) ?? 'This month'

export const payrollSearch = (tab: PayrollTab, month: string | undefined): { tab?: string; m?: string } => ({
  ...(tab === 'This month' ? {} : { tab }),
  ...(month ? { m: month } : {}),
})
