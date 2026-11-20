import { z } from 'zod/mini'
import { http } from '@/shared/lib/http/client'

const Status = z.enum(['draft', 'issued', 'partly_paid', 'paid', 'credited', 'overdue', 'void'])
const Method = z.enum(['ach', 'wire', 'check', 'card', 'other'])

const Invoice = z.object({
  id: z.string(),
  number: z.nullable(z.string()),
  client_id: z.string(),
  client_code: z.string(),
  client_name: z.string(),
  period_month: z.nullable(z.string()),
  month: z.nullable(z.string()),
  issued_on: z.nullable(z.string()),
  due_on: z.nullable(z.string()),
  status: Status,
  line_count: z.number(),
  subtotal: z.string(),
  total: z.string(),
  paid: z.string(),
  credited: z.string(),
  outstanding: z.string(),
  voided_at: z.nullable(z.string()),
})

const Line = z.object({
  id: z.string(),
  order_id: z.nullable(z.string()),
  description: z.string(),
  quantity: z.number(),
  unit_amount: z.string(),
  amount: z.string(),
})

const Payment = z.object({
  id: z.string(),
  invoice_id: z.string(),
  received_on: z.string(),
  amount: z.string(),
  method: Method,
  reference: z.nullable(z.string()),
  created_at: z.string(),
})

const Credit = z.object({
  id: z.string(),
  number: z.string(),
  invoice_id: z.string(),
  issued_on: z.string(),
  amount: z.string(),
  reason_note: z.string(),
  created_at: z.string(),
})

const Detail = z.extend(Invoice, {
  void_note: z.nullable(z.string()),
  client_snapshot: z.record(z.string(), z.unknown()),
  lines: z.array(Line),
  payments: z.array(Payment),
  credit_notes: z.array(Credit),
})

const Unbilled = z.object({
  order_id: z.string(),
  number: z.string(),
  client_id: z.string(),
  client_code: z.string(),
  client_name: z.string(),
  invoices_every_order: z.boolean(),
  client_file_number: z.nullable(z.string()),
  delivered_at: z.string(),
  month: z.string(),
  fee: z.string(),
})

const Matrix = z.object({
  months: z.array(z.string()),
  clients: z.array(z.object({ client_id: z.string(), code: z.string(), name: z.string(), total: z.string() })),
  cells: z.array(z.object({ client_id: z.string(), month: z.string(), invoices: z.number(), amount: z.string() })),
  month_totals: z.record(z.string(), z.string()),
  grand_total: z.string(),
})

const InvoiceList = z.object({
  rows: z.array(Invoice),
  total: z.number(),
  totals: z.object({ billed: z.string(), paid: z.string(), due: z.string() }),
  counts: z.record(z.string(), z.number()),
})

const AgeRow = z.object({
  not_yet_due: z.string(),
  days_1_30: z.string(),
  days_31_60: z.string(),
  days_61_90: z.string(),
  over_90: z.string(),
  total: z.string(),
  client_name: z.string(),
})

export type WireAgeRow = z.infer<typeof AgeRow>

export type WireInvoice = z.infer<typeof Invoice>
export type WireUnbilled = z.infer<typeof Unbilled>
export type WireMatrix = z.infer<typeof Matrix>
export type InvoiceStatus = z.infer<typeof Status>
export type PaymentMethod = z.infer<typeof Method>

export interface InvoiceQuery {
  client_id?: string
  status?: InvoiceStatus
  month?: string
  issued_from?: string
  issued_to?: string
}

const queryOf = (q: object): string => {
  const p = new URLSearchParams()
  for (const [k, v] of Object.entries(q)) if (typeof v === 'string' && v) p.set(k, v)
  const text = p.toString()
  return text ? `?${text}` : ''
}

export const fetchInvoices = (q: InvoiceQuery = {}) => http.get(`/invoices${queryOf(q)}`, { schema: z.array(Invoice) })
export const fetchInvoiceList = (p: URLSearchParams) => http.get(`/invoices/list?${p.toString()}`, { schema: InvoiceList })
export const fetchAgeing = () => http.get('/invoices/ageing', { schema: z.object({ rows: z.array(AgeRow) }) })
export const fetchUnbilled = () => http.get('/invoices/unbilled', { schema: z.array(Unbilled) })
export const fetchMatrix = () => http.get('/invoices/matrix', { schema: Matrix })
export const fetchInvoice = (id: string) => http.get(`/invoices/${id}`, { schema: Detail })
export const fetchInvoicesCsv = (q: InvoiceQuery = {}) => http.get<string>(`/invoices/export.csv${queryOf(q)}`, { text: true })

export const createDraft = (body: { client_id: string; month?: string; order_id?: string }) =>
  http.post('/invoices/drafts/add', body, { schema: Detail })
export const issueInvoice = (id: string, issuedOn?: string) =>
  http.post(`/invoices/${id}/issue`, issuedOn ? { issued_on: issuedOn } : {}, { schema: Detail })
export const voidDraft = (id: string, note: string) => http.post(`/invoices/${id}/void`, { note }, { schema: Detail })
export const recordPayment = (id: string, body: { amount: string; received_on?: string; method: PaymentMethod; reference?: string }) =>
  http.post(`/invoices/${id}/payments/add`, body, { schema: Detail })
export const addCreditNote = (id: string, body: { amount?: string; reason_note: string; issued_on?: string }) =>
  http.post(`/invoices/${id}/credit-notes/add`, body, { schema: Detail })
