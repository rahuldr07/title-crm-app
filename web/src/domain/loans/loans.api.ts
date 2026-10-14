import { z } from 'zod/mini'
import { http } from '@/shared/lib/http/client'

const Kind = z.enum(['loan', 'advance'])
const Status = z.enum(['requested', 'active', 'paused', 'rejected', 'cancelled', 'closed'])
const Move = z.enum(['approve', 'reject', 'pause', 'resume', 'cancel'])
const Action = z.enum(['requested', 'approved', 'rejected', 'paused', 'resumed', 'cancelled', 'closed'])

const Loan = z.object({
  id: z.string(),
  staff_member_id: z.string(),
  staff_name: z.string(),
  kind: Kind,
  amount: z.string(),
  emi: z.string(),
  recovered: z.string(),
  outstanding: z.string(),
  status: Status,
  note: z.string(),
  requested_at: z.string(),
  decided_at: z.nullable(z.string()),
  decided_by_id: z.nullable(z.string()),
  decision_note: z.nullable(z.string()),
  taken_on: z.nullable(z.string()),
  can_decide: z.boolean(),
})

const Limit = z.object({ kind: Kind, monthly_pay: z.string(), limit: z.string(), annual_ctc_known: z.boolean() })

const Row = z.object({
  seq: z.number(),
  period: z.string(),
  amount: z.string(),
  paid: z.boolean(),
  opening_balance: z.string(),
  perquisite: z.string(),
})

const Preview = z.object({
  allowed: z.boolean(),
  problems: z.array(z.object({ code: z.string(), detail: z.string() })),
  limit: Limit,
  months: z.number(),
  schedule: z.array(Row),
  perquisite_total: z.string(),
})

const Detail = z.object({
  loan: Loan,
  events: z.array(z.object({ action: Action, at: z.string(), actor_id: z.nullable(z.string()), note: z.nullable(z.string()) })),
  recoveries: z.array(z.object({ period: z.string(), amount: z.string(), run_id: z.nullable(z.string()), recovered_at: z.string() })),
  schedule: z.array(Row),
  perquisite_total: z.string(),
})

const Settings = z.object({
  advance_bps_of_monthly: z.number(),
  loan_bps_of_monthly: z.number(),
  max_months: z.number(),
  benchmark_bps: z.number(),
  perquisite_exempt_below: z.string(),
  benchmark_note: z.string(),
  saved: z.boolean(),
})

export type WireLoan = z.infer<typeof Loan>
export type WireLimit = z.infer<typeof Limit>
export type WireLoanPreview = z.infer<typeof Preview>
export type WireLoanDetail = z.infer<typeof Detail>
export type WireLoanSettings = z.infer<typeof Settings>
export type WireScheduleRow = z.infer<typeof Row>
export type LoanKindCode = z.infer<typeof Kind>
export type LoanStatusCode = z.infer<typeof Status>
export type LoanMove = z.infer<typeof Move>
export type LoanActionCode = z.infer<typeof Action>

export interface LoanTerms {
  kind: LoanKindCode
  amount: string
  emi: string
}

export const fetchLoans = () => http.get('/loans', { schema: z.array(Loan) })
export const fetchLoanSettings = () => http.get('/loans/settings', { schema: Settings })
export const fetchLoanDetail = (id: string) => http.get(`/loans/${id}`, { schema: Detail })
export const previewLoan = (body: LoanTerms) => http.post('/loans/preview', body, { schema: Preview })
export const requestLoan = (body: LoanTerms & { note: string }) => http.post('/loans/add', body, { schema: z.string() })
export const moveLoan = (id: string, move: LoanMove, note?: string) => http.post(`/loans/${id}/move`, { move, ...(note ? { note } : {}) })
export const changeLoanSettings = (body: Omit<WireLoanSettings, 'saved'>) => http.post('/loans/settings/change', body, { schema: Settings })
