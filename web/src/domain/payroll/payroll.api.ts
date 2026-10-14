import { z } from 'zod/mini'
import { http } from '@/shared/lib/http/client'

const Money = z.string()
const Free = z.record(z.string(), z.unknown())

const Line = z.object({ code: z.string(), label: z.string(), amount: Money })

const Totals = z.object({
  people: z.number(),
  gross: Money,
  deductions: Money,
  reimbursed: Money,
  net: Money,
  pf_employee: Money,
  pf_employer: Money,
  edli: Money,
  pf_admin: Money,
  esi_employee: Money,
  esi_employer: Money,
  professional_tax: Money,
  tds: Money,
  other_deductions: Money,
  gratuity: Money,
  lop_days: Money,
  overtime: Money,
  employer_cost: Money,
})

const Run = z.object({
  id: z.string(),
  month: z.string(),
  status: z.string(),
  approved_at: z.nullable(z.string()),
  approved_by_id: z.nullable(z.string()),
  published_at: z.nullable(z.string()),
  payslip_count: z.number(),
  documents_ready: z.number(),
  created_at: z.string(),
})

const Check = z.object({
  code: z.string(),
  staff_member_id: z.string(),
  name: z.string(),
  detail: z.string(),
  blocks_bank_file: z.boolean(),
})

const Adjustment = z.object({
  id: z.string(),
  staff_member_id: z.string(),
  kind: z.string(),
  label: z.string(),
  amount: Money,
})

const SlipSummary = z.object({
  staff_member_id: z.string(),
  name: z.string(),
  departments: z.array(z.string()),
  payslip_id: z.nullable(z.string()),
  has_document: z.boolean(),
  lop_days: Money,
  gross: Money,
  deductions: Money,
  net: Money,
  tds: Money,
  warnings: z.array(z.string()),
})

const RunDetail = z.object({
  run: Run,
  live: z.boolean(),
  totals: Totals,
  people: z.array(SlipSummary),
  checks: z.array(Check),
  adjustments: z.array(Adjustment),
})

const YearToDate = z.object({ gross: Money, deductions: Money, net: Money, tds: Money, months: z.number() })

const Payslip = z.object({
  payslip_id: z.nullable(z.string()),
  run_id: z.string(),
  staff_member_id: z.string(),
  name: z.string(),
  employee_code: z.nullable(z.string()),
  departments: z.array(z.string()),
  month: z.string(),
  live: z.boolean(),
  status: z.string(),
  days: Free,
  earnings: z.array(Line),
  deductions: z.array(Line),
  reimbursements: z.array(Line),
  employer: z.array(Line),
  gross: Money,
  total_deductions: Money,
  reimbursed: Money,
  net: Money,
  net_in_words: z.string(),
  structure: Free,
  statutory: Free,
  year_to_date: YearToDate,
  has_document: z.boolean(),
  warnings: z.array(z.string()),
  occurred_at: z.nullable(z.string()),
})

const Mine = z.object({
  payslip_id: z.string(),
  month: z.string(),
  gross: Money,
  deductions: Money,
  net: Money,
  published_at: z.nullable(z.string()),
})

const RegisterRow = z.object({
  staff_member_id: z.string(),
  name: z.string(),
  department: z.string(),
  lop_days: Money,
  gross: Money,
  pf: Money,
  esi: Money,
  pt: Money,
  tds: Money,
  other: Money,
  net: Money,
})

const Register = z.object({ month: z.string(), rows: z.array(RegisterRow), totals: Totals })

const Remit = z.object({ label: z.string(), amount: Money, due_on: z.nullable(z.string()) })

const Cost = z.object({ month: z.string(), lines: z.array(Line), total: Money, net_pay: Money, remit: z.array(Remit) })

const Export = z.object({
  kind: z.string(),
  period: z.string(),
  row_count: z.number(),
  total: z.nullable(Money),
  checksum: z.string(),
  note: z.nullable(z.string()),
  missing: z.array(z.string()),
  filename: z.string(),
  text: z.string(),
})

const Form138 = z.object({
  form: z.string(),
  certificate: z.string(),
  section: z.string(),
  quarter: z.string(),
  financial_year: z.number(),
  rows: z.array(z.object({ name: z.string(), pan: z.nullable(z.string()), months: z.array(Free), gross: Money, tds: Money })),
  total_gross: Money,
  total_tds: Money,
  missing_pan: z.array(z.string()),
  runs_included: z.array(z.string()),
})

const Settlement = z.object({
  id: z.nullable(z.string()),
  staff_member_id: z.string(),
  name: z.string(),
  status: z.string(),
  last_working_on: z.string(),
  lines: z.array(Line),
  net: Money,
  gratuity: Free,
  leave: Free,
  salary_in_run: z.boolean(),
  approved_at: z.nullable(z.string()),
  paid_on: z.nullable(z.string()),
})

const Settings = z.object({
  version: z.number(),
  state: z.string(),
  days_basis: z.string(),
  fixed_days: z.number(),
  overtime_base: z.string(),
  standard_day_minutes: z.number(),
  encash_leave: z.boolean(),
  encashment_divisor: z.number(),
})

const Structure = z.object({
  id: z.string(),
  staff_member_id: z.nullable(z.string()),
  effective_on: z.string(),
  basic_bps: z.number(),
  hra_bps_of_basic: z.number(),
  gratuity_bps_of_basic: z.number(),
  pf_on_full_basic: z.boolean(),
  salary_credit_day: z.number(),
})

const Rate = z.object({
  id: z.string(),
  kind: z.string(),
  state_name: z.nullable(z.string()),
  effective_on: z.string(),
  settings: Free,
  source_note: z.string(),
  confirm_with_ca: z.boolean(),
  confirmed_at: z.nullable(z.string()),
  in_force: z.boolean(),
})

const PreviewPerson = z.object({
  staff_member_id: z.string(),
  name: z.string(),
  before_net: Money,
  after_net: Money,
  before_gross: Money,
  after_gross: Money,
  before_employer_cost: Money,
  after_employer_cost: Money,
  change: Money,
})

const SettingsPreview = z.object({
  month: z.string(),
  people: z.array(PreviewPerson),
  before: Totals,
  after: Totals,
  net_change: Money,
  cost_change: Money,
})

export type WireTotals = z.infer<typeof Totals>
export type WireRun = z.infer<typeof Run>
export type WireCheck = z.infer<typeof Check>
export type WireAdjustment = z.infer<typeof Adjustment>
export type WireSlipSummary = z.infer<typeof SlipSummary>
export type WireRunDetail = z.infer<typeof RunDetail>
export type WireLine = z.infer<typeof Line>
export type WirePayslip = z.infer<typeof Payslip>
export type WireMine = z.infer<typeof Mine>
export type WireRegister = z.infer<typeof Register>
export type WireCost = z.infer<typeof Cost>
export type WireExport = z.infer<typeof Export>
export type WireForm138 = z.infer<typeof Form138>
export type WireSettlement = z.infer<typeof Settlement>
export type WireSettings = z.infer<typeof Settings>
export type WireStructure = z.infer<typeof Structure>
export type WireRate = z.infer<typeof Rate>
export type WireSettingsPreview = z.infer<typeof SettingsPreview>

export type AdjustmentKind = 'arrears' | 'reimbursement' | 'deduction'

export interface AdjustmentBody {
  staff_member_id: string
  kind: AdjustmentKind
  label: string
  amount: string
}

export interface Entry {
  label: string
  amount: string
}

export interface SettlementBody {
  staff_member_id: string
  last_working_on: string
  recoveries: Entry[]
  additions: Entry[]
  fixed_term: boolean
}

export type SettingsBody = Omit<WireSettings, never>

export interface StructureBody {
  staff_member_id?: string
  effective_on: string
  basic_bps: number
  hra_bps_of_basic: number
  gratuity_bps_of_basic: number
  pf_on_full_basic: boolean
  salary_credit_day: number
}

export interface PreviewBody {
  month?: string
  settings?: SettingsBody
  structure?: Pick<StructureBody, 'basic_bps' | 'hra_bps_of_basic' | 'gratuity_bps_of_basic' | 'pf_on_full_basic'>
}

export const fetchRuns = () => http.get('/payroll/runs', { schema: z.array(Run) })
export const fetchRun = (id: string) => http.get(`/payroll/runs/${id}`, { schema: RunDetail })
export const fetchRegister = (id: string) => http.get(`/payroll/runs/${id}/register`, { schema: Register })
export const fetchRegisterCsv = (id: string) => http.get<string>(`/payroll/runs/${id}/register.csv`, { text: true })
export const fetchCost = (id: string) => http.get(`/payroll/runs/${id}/cost`, { schema: Cost })
export const fetchPayslip = (runId: string, staffId: string) => http.get(`/payroll/runs/${runId}/payslips/${staffId}`, { schema: Payslip })
export const fetchMine = () => http.get('/payslips', { schema: z.array(Mine) })
export const fetchMyPayslip = (id: string) => http.get(`/payslips/${id}`, { schema: Payslip })
export const fetchSettings = () => http.get('/payroll/settings', { schema: Settings })
export const fetchStructures = () => http.get('/payroll/structures', { schema: z.array(Structure) })
export const fetchRates = () => http.get('/payroll/rates', { schema: z.array(Rate) })
export const fetchSettlements = () => http.get('/payroll/settlements', { schema: z.array(Settlement) })

export const previewSettings = (body: PreviewBody) => http.post('/payroll/settings/preview', body, { schema: SettingsPreview })
export const previewSettlement = (body: SettlementBody) => http.post('/payroll/settlements/preview', body, { schema: Settlement })

export const createRun = (month: string) => http.post('/payroll/runs/add', { month }, { schema: Run })
export const deleteRun = (id: string) => http.post(`/payroll/runs/${id}/delete`)
export const addAdjustment = (runId: string, body: AdjustmentBody) => http.post(`/payroll/runs/${runId}/adjustments/add`, body, { schema: Adjustment })
export const removeAdjustment = (runId: string, id: string) => http.post(`/payroll/runs/${runId}/adjustments/${id}/remove`)
export const approveRun = (id: string) => http.post(`/payroll/runs/${id}/approve`, undefined, { schema: Run })
export const publishRun = (id: string) => http.post(`/payroll/runs/${id}/publish`, undefined, { schema: Run })
export const bankFile = (id: string) => http.post(`/payroll/runs/${id}/files/bank`, undefined, { schema: Export })
export const ecrFile = (id: string) => http.post(`/payroll/runs/${id}/files/ecr`, undefined, { schema: Export })
export const esiFile = (id: string) => http.post(`/payroll/runs/${id}/files/esi`, undefined, { schema: Export })
export const form138 = (financial_year: number, quarter: number) => http.post('/payroll/forms/138', { financial_year, quarter }, { schema: Form138 })

export const changeSettings = (body: SettingsBody) => http.post('/payroll/settings/change', body, { schema: Settings })
export const setStructure = (body: StructureBody) => http.post('/payroll/structures/set', body, { schema: Structure })
export const confirmRate = (id: string) => http.post(`/payroll/rates/${id}/confirm`, undefined, { schema: Rate })

export const createSettlement = (body: SettlementBody) => http.post('/payroll/settlements/add', body, { schema: z.string() })
export const discardSettlement = (id: string) => http.post(`/payroll/settlements/${id}/discard`)
export const approveSettlement = (id: string) => http.post(`/payroll/settlements/${id}/approve`)
export const paySettlement = (id: string, paid_on: string) => http.post(`/payroll/settlements/${id}/pay`, { paid_on })
