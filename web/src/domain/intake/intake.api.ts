import { z } from 'zod/mini'
import { http } from '@/shared/lib/http/client'
import { OrderDetail, type Seen } from '@/domain/orders/orders.api'

const Attachment = z.object({ id: z.string(), filename: z.string(), content_type: z.string(), size: z.number() })

const Message = z.object({
  id: z.string(),
  received_at: z.string(),
  from_address: z.string(),
  from_name: z.nullable(z.string()),
  to_address: z.string(),
  subject: z.nullable(z.string()),
  attachments: z.array(Attachment),
  attachments_dropped: z.number(),
})

const Source = z.object({
  document: z.string(),
  page: z.nullable(z.number()),
  box: z.nullable(z.array(z.number())),
  line: z.nullable(z.number()),
  quote: z.string(),
})

const Option = z.object({ value: z.union([z.string(), z.array(z.string())]), from: z.enum(['form', 'email', 'other']), source: Source })

const Reading = z.object({
  state: z.enum(['read', 'unsure', 'conflict', 'missing', 'unreadable', 'confirmed', 'chosen', 'typed', 'left_for_searcher']),
  source: z.nullable(Source),
  options: z.array(Option),
  by: z.enum(['rules', 'claude']),
})

const Instruction = z.object({ text: z.string(), source: z.nullable(Source), only_in_email: z.boolean(), stages: z.array(z.string()) })

const Change = z.object({ field: z.string(), order: z.nullable(z.string()), draft: z.nullable(z.string()) })

const Step = z.string()

const Event = z.object({
  at: z.string(),
  step: Step,
  result: z.enum(['done', 'failed', 'skipped']),
  detail: z.record(z.string(), z.unknown()),
  by: z.nullable(z.string()),
})

const flag = z.pipe(z.nullish(z.boolean()), z.transform((v) => v ?? false))

const DraftKind = z.enum(['new_order', 'change', 'cancel', 'question', 'not_order'])

const Draft = z.object({
  id: z.string(),
  status: z.enum(['ready', 'needs_review', 'created', 'dismissed']),
  created_at: z.string(),
  message: Message,
  client_id: z.nullable(z.string()),
  client_file_number: z.nullable(z.string()),
  product_id: z.nullable(z.string()),
  tier: z.enum(['standard', 'priority', 'rush']),
  property_street: z.nullable(z.string()),
  property_city: z.nullable(z.string()),
  property_state: z.nullable(z.string()),
  property_zip: z.nullable(z.string()),
  county_id: z.nullable(z.string()),
  buyers: z.array(z.string()),
  sellers: z.array(z.string()),
  evidence: z.record(z.string(), z.string()),
  missing: z.array(z.string()),
  duplicate_of_order_number: z.nullable(z.string()),
  order_number: z.nullable(z.string()),
  dismiss_reason: z.nullable(z.string()),
  corrected: z.array(z.string()),
  parcel_number: z.nullable(z.string()),
  legal_description: z.nullable(z.string()),
  lender: z.nullable(z.string()),
  former_names: z.array(z.string()),
  instructions: z.array(Instruction),
  readings: z.record(z.string(), Reading),
  reading: z.enum(['reading', 'done']),
  changes: z.array(Change),
  applied: z.boolean(),
  duplicate_of_order_status: z.nullable(z.string()),
  duplicate_of_order_version: z.nullable(z.number()),
  duplicate_of_order_created_at: z.nullable(z.string()),
  problem: z.nullable(z.string()),
  ordered_by_address: z.nullish(z.string()),
  ordered_by_name: z.nullish(z.string()),
  client_via: z.nullish(z.enum(['sender', 'forward'])),
  forwarded_by_client: z.optional(z.boolean()),
  kind: z.pipe(z.nullish(DraftKind), z.transform((v) => v ?? 'new_order')),
  position: z.pipe(z.nullish(z.number()), z.transform((v) => v ?? 0)),
  orders_in_mail: z.pipe(z.nullish(z.number()), z.transform((v) => v ?? 1)),
  automatic: flag,
  reasons: z.pipe(z.nullish(z.array(z.string())), z.transform((v) => v ?? null)),
  skipped: z.nullish(z.string()),
  decided_at: z.pipe(z.nullish(z.string()), z.transform((v) => v ?? null)),
})

const DraftDetail = z.extend(Draft, { text_body: z.nullable(z.string()), history: z.array(Event) })

const Address = z.object({ address: z.nullable(z.string()), created_at: z.nullable(z.string()), can_rotate: z.boolean(), automatic_paused: flag })

const Shadow = z.object({ decided: z.number(), would_create: z.number(), right: z.number(), automatic: z.boolean(), paused: z.boolean() })

const Made = z.object({ number: z.string() })

const Page = z.object({ id: z.string(), number: z.number(), ratio: z.number(), scanned: z.boolean() })

const File = z.object({
  id: z.string(),
  filename: z.string(),
  content_type: z.string(),
  size: z.number(),
  role: z.nullable(z.enum(['form', 'other', 'file'])),
  read_state: z.nullable(z.string()),
  page_count: z.nullable(z.number()),
  pages_kept: z.nullable(z.number()),
  pages: z.array(Page),
})

const Documents = z.object({
  message_id: z.string(),
  email: z.object({ from_address: z.string(), from_name: z.nullable(z.string()), subject: z.string(), received_at: z.string(), lines: z.array(z.string()) }),
  files: z.array(File),
})

const OrderDocuments = z.object({
  messages: z.array(Documents),
  readings: z.record(z.string(), Reading),
  instructions: z.array(Instruction),
  legal_description: z.nullable(z.string()),
  lender: z.nullable(z.string()),
  former_names: z.array(z.string()),
  applied_at: z.nullable(z.string()),
  history: z.array(Event),
})

const Alias = z.object({
  id: z.string(),
  kind: z.enum(['client_address', 'product', 'county']),
  text: z.string(),
  target_id: z.string(),
  target_name: z.nullable(z.string()),
  learned_at: z.string(),
  by: z.nullable(z.string()),
})

export type WireDraft = z.infer<typeof Draft>
export type DraftKind = z.infer<typeof DraftKind>
export type IntakeEvent = z.infer<typeof Event>
export type Source = z.infer<typeof Source>
export type Reading = z.infer<typeof Reading>
export type Instruction = z.infer<typeof Instruction>
export type Documents = z.infer<typeof Documents>
export type OrderDocuments = z.infer<typeof OrderDocuments>

export interface DraftChange {
  client_id?: string | null
  client_file_number?: string | null
  product_id?: string | null
  tier?: 'standard' | 'priority' | 'rush'
  property_street?: string | null
  property_city?: string | null
  property_state?: string | null
  property_zip?: string | null
  county_id?: string | null
  buyers?: string[] | null
  sellers?: string[] | null
  parcel_number?: string | null
  legal_description?: string | null
  lender?: string | null
  confirm?: string[]
  leave_for_searcher?: string[]
}

export const fetchIntakeAddress = () => http.get('/intake/address', { schema: Address })
export const rotateIntakeAddress = () => http.post('/intake/address/rotate', undefined, { schema: Address })
export const pauseAutomatic = (paused: boolean) => http.post('/intake/automatic', { paused }, { schema: Address })
export const fetchShadow = (clientId: string) => http.get(`/intake/clients/${encodeURIComponent(clientId)}/shadow`, { schema: Shadow })
export type DraftStatus = WireDraft['status']

export const fetchDrafts = (status: DraftStatus) => http.get(`/intake/drafts?status=${status}&limit=200`, { schema: z.array(Draft) })
export const fetchWaitingCount = () => http.get('/intake/drafts/count', { schema: z.object({ count: z.number() }) })
export const changeDraft = (id: string, body: DraftChange) => http.post(`/intake/drafts/${id}/change`, body, { schema: DraftDetail })
export const createFromDraft = (id: string, confirmDuplicate: boolean) =>
  http.post(`/intake/drafts/${id}/create-order`, confirmDuplicate ? { confirm_duplicate: true } : {}, { schema: Made })
export const dismissDraft = (id: string, reason: string) => http.post(`/intake/drafts/${id}/dismiss`, { reason }, { schema: DraftDetail })
export const retryDraft = (id: string) => http.post(`/intake/drafts/${id}/retry`, undefined, { schema: DraftDetail })
export const reopenDraft = (id: string) => http.post(`/intake/drafts/${id}/reopen`, undefined, { schema: DraftDetail })

export const applyToOrder = (id: string, seen: Seen) => http.post(`/intake/drafts/${id}/apply-to-order`, seen, { schema: OrderDetail })
export const fetchDraft = (id: string) => http.get(`/intake/drafts/${id}`, { schema: DraftDetail })
export const fetchDraftDocuments = (id: string) => http.get(`/intake/drafts/${id}/documents`, { schema: Documents })
export const fetchOrderDocuments = (orderUuid: string) => http.get(`/intake/orders/${orderUuid}/documents`, { schema: OrderDocuments })

export const pageImageHref = (pageId: string, size: 'full' | 'thumb'): string => `/api/intake/pages/${pageId}/image?size=${size}`
export const attachmentHref = (id: string): string => `/api/intake/attachments/${id}`

export const fetchAliases = (clientId: string) => http.get(`/intake/aliases?client_id=${encodeURIComponent(clientId)}`, { schema: z.array(Alias) })
export const removeAlias = (id: string) => http.post(`/intake/aliases/${id}/remove`, undefined)
