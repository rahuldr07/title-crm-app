import { z } from 'zod/mini'
import { http } from '@/shared/lib/http/client'

const EntryKind = z.enum(['credit', 'debit'])

const Box = z.object({
  id: z.string(),
  name: z.string(),
  custodian_staff_id: z.string(),
  custodian_name: z.string(),
  float_amount: z.string(),
  entry_limit: z.string(),
  count_every_days: z.number(),
  balance: z.string(),
  last_counted_on: z.nullable(z.string()),
  count_due: z.boolean(),
  unvouched: z.number(),
  retired: z.boolean(),
})

const Row = z.object({
  id: z.string(),
  voucher: z.number(),
  kind: EntryKind,
  what: z.string(),
  party: z.nullable(z.string()),
  amount: z.string(),
  occurred_on: z.string(),
  receipt: z.boolean(),
  balance_before: z.string(),
  balance_after: z.string(),
  recorded_by_id: z.nullable(z.string()),
})

const Count = z.object({
  id: z.string(),
  box_id: z.string(),
  counted: z.string(),
  counted_at: z.string(),
  counted_by_id: z.nullable(z.string()),
  note: z.nullable(z.string()),
  expected: z.nullable(z.string()),
  variance: z.nullable(z.string()),
})

export type WireBox = z.infer<typeof Box>
export type WireLedgerRow = z.infer<typeof Row>
export type WireCount = z.infer<typeof Count>
export type EntryKindCode = z.infer<typeof EntryKind>

export interface BoxBody {
  name: string
  custodian_staff_id: string
  float_amount: string
  entry_limit: string
  count_every_days: number
}

export const fetchBoxes = () => http.get('/petty-cash/boxes', { schema: z.array(Box) })
export const fetchLedger = (id: string) => http.get(`/petty-cash/boxes/${id}/ledger`, { schema: z.array(Row) })
export const fetchCounts = (id: string) => http.get(`/petty-cash/boxes/${id}/counts`, { schema: z.array(Count) })
export const addBox = (body: BoxBody) => http.post('/petty-cash/boxes/add', body, { schema: Box })
export const changeBox = (id: string, body: Partial<BoxBody>) => http.post(`/petty-cash/boxes/${id}/change`, body, { schema: Box })
export const addEntry = (id: string, body: { kind: EntryKindCode; what: string; party?: string; amount: string; receipt: boolean }) =>
  http.post(`/petty-cash/boxes/${id}/entries/add`, body, { schema: Row })
export const addCount = (id: string, body: { counted: string; note?: string }) => http.post(`/petty-cash/boxes/${id}/counts/add`, body, { schema: Count })
