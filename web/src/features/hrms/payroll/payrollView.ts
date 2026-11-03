export const PAYROLL_TABS = ['The run', 'Register', 'Cost and statutory', 'Leavers'] as const

export type PayrollTab = (typeof PAYROLL_TABS)[number]

export const payrollTab = (param: string | undefined): PayrollTab => PAYROLL_TABS.find((t) => t === param) ?? 'The run'

export const payrollSearch = (tab: PayrollTab, month: string | undefined): { tab?: string; m?: string } => ({
  ...(tab === 'The run' ? {} : { tab }),
  ...(month ? { m: month } : {}),
})
