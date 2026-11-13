import { z } from 'zod/mini'
import { http } from '@/shared/lib/http/client'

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
})

const DraftDetail = z.extend(Draft, { text_body: z.nullable(z.string()) })

const Address = z.object({ address: z.nullable(z.string()), created_at: z.nullable(z.string()), can_rotate: z.boolean() })

const Made = z.object({ number: z.string() })

export type WireDraft = z.infer<typeof Draft>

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
}

export const fetchIntakeAddress = () => http.get('/intake/address', { schema: Address })
export const rotateIntakeAddress = () => http.post('/intake/address/rotate', undefined, { schema: Address })
export type DraftStatus = WireDraft['status']

export const fetchDrafts = (status: DraftStatus) => http.get(`/intake/drafts?status=${status}&limit=200`, { schema: z.array(Draft) })
export const fetchWaitingCount = () => http.get('/intake/drafts/count', { schema: z.object({ count: z.number() }) })
export const changeDraft = (id: string, body: DraftChange) => http.post(`/intake/drafts/${id}/change`, body, { schema: DraftDetail })
export const createFromDraft = (id: string, confirmDuplicate: boolean) =>
  http.post(`/intake/drafts/${id}/create-order`, confirmDuplicate ? { confirm_duplicate: true } : {}, { schema: Made })
export const dismissDraft = (id: string, reason: string) => http.post(`/intake/drafts/${id}/dismiss`, { reason }, { schema: DraftDetail })
export const reopenDraft = (id: string) => http.post(`/intake/drafts/${id}/reopen`, undefined, { schema: DraftDetail })

export const attachmentHref = (id: string): string => `/api/intake/attachments/${id}`
