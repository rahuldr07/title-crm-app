export const PAYROLL_TABS = ['This month', 'Register', 'Payroll costs and filings', 'Leaving employees'] as const

export type PayrollTab = (typeof PAYROLL_TABS)[number]

export const MAIN_TAB_NAME: Partial<Record<PayrollTab, string>> = { 'Payroll costs and filings': 'Cost and filings', 'Leaving employees': 'People leaving' }

const OLD: Record<string, PayrollTab> = { 'The run': 'This month', 'Cost and statutory': 'Payroll costs and filings', 'Cost and filings': 'Payroll costs and filings', Leavers: 'Leaving employees', 'People leaving': 'Leaving employees' }

export const payrollTab = (param: string | undefined): PayrollTab => PAYROLL_TABS.find((t) => t === param) ?? (param ? OLD[param] : undefined) ?? 'This month'

export const payrollSearch = (tab: PayrollTab, month: string | undefined): { tab?: string; m?: string } => ({
  ...(tab === 'This month' ? {} : { tab }),
  ...(month ? { m: month } : {}),
})
