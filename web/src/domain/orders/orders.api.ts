import { z } from 'zod/mini'
import { http } from '@/shared/lib/http/client'
import type { WaitingOn } from '@/data/workflow'

const Stage = z.object({
  stage: z.string(),
  status: z.string(),
  started_at: z.nullable(z.string()),
  working_since: z.nullable(z.string()),
  finished_at: z.nullable(z.string()),
  finished_by_id: z.nullable(z.string()),
  checkpoint_at: z.nullable(z.string()),
  assignee_id: z.nullable(z.string()),
  assignee_name: z.optional(z.nullable(z.string())),
})

const Event = z.object({
  id: z.string(),
  kind: z.string(),
  from_status_code: z.nullable(z.string()),
  to_status_code: z.nullable(z.string()),
  reason: z.nullable(z.string()),
  note: z.nullable(z.string()),
  data: z.record(z.string(), z.unknown()),
  actor_id: z.nullable(z.string()),
  occurred_at: z.string(),
})

const Wait = z.object({
  status: z.string(),
  from_status: z.string(),
  waiting_on: z.nullable(z.enum(['client', 'county', 'lead'])),
  reason: z.nullable(z.string()),
  started_at: z.string(),
  set_by_id: z.nullable(z.string()),
  set_by_name: z.nullable(z.string()),
})

const Order = z.object({
  id: z.string(),
  number: z.string(),
  client_id: z.string(),
  client_code: z.string(),
  client_name: z.string(),
  product_id: z.string(),
  product_code: z.string(),
  product_name: z.string(),
  client_file_number: z.nullable(z.string()),
  tier: z.enum(['standard', 'priority', 'rush']),
  status: z.string(),
  resume_status: z.nullable(z.string()),
  standing: z.enum(['done', 'canceled', 'paused', 'late', 'soon', 'open']),
  sla_standing: z.nullable(z.enum(['on_track', 'at_risk', 'breached', 'paused'])),
  property_street: z.string(),
  property_city: z.string(),
  property_state: z.string(),
  property_zip: z.nullable(z.string()),
  county_id: z.nullable(z.string()),
  received_at: z.string(),
  promise_hours: z.number(),
  turnaround_hours: z.number(),
  due_at: z.string(),
  paused_at: z.nullable(z.string()),
  delivered_at: z.nullable(z.string()),
  rate_card_id: z.nullable(z.string()),
  fee: z.nullable(z.string()),
  cancelled_at: z.nullable(z.string()),
  cancel_reason: z.nullable(z.string()),
  cancel_note: z.nullable(z.string()),
  reopened_at: z.nullable(z.string()),
  reopen_reason: z.nullable(z.string()),
  reopen_note: z.nullable(z.string()),
  lock_version: z.number(),
  stages: z.array(Stage),
  waiting: z.optional(z.nullable(Wait)),
})

const Note = z.object({
  id: z.string(),
  body: z.string(),
  visibility: z.optional(z.enum(['internal', 'client_visible'])),
  author_id: z.string(),
  created_at: z.string(),
})

const Cost = z.object({
  id: z.string(),
  description: z.string(),
  amount: z.string(),
  billable: z.optional(z.boolean()),
  created_at: z.string(),
})

const OrderDetail = z.extend(Order, {
  events: z.array(Event),
  notes: z.array(Note),
  costs: z.nullable(z.array(Cost)),
  parcel_number: z.nullable(z.string()),
  effective_on: z.nullable(z.string()),
  instructions: z.nullable(z.string()),
  buyers: z.array(z.string()),
  sellers: z.array(z.string()),
})

export type WireNote = z.infer<typeof Note>
export type WireCost = z.infer<typeof Cost>
export type WireOrderDetail = z.infer<typeof OrderDetail>

export type WireStage = z.infer<typeof Stage>
export type WireEvent = z.infer<typeof Event>
export type WireOrder = z.infer<typeof Order>

export const PAGE = 200
export const MAX_PAGES = 5

export interface OrderCursor {
  before_received_at: string
  before_id: string
}

export const fetchOrderPage = (cursor?: OrderCursor) => {
  const query = new URLSearchParams({ limit: String(PAGE) })
  if (cursor) {
    query.set('before_received_at', cursor.before_received_at)
    query.set('before_id', cursor.before_id)
  }
  return http.get(`/orders?${query.toString()}`, { schema: z.array(Order) })
}

export const fetchOrdersMatching = (q: string, clientId?: string) => {
  const query = new URLSearchParams({ limit: '50', q })
  if (clientId) query.set('client_id', clientId)
  return http.get(`/orders?${query.toString()}`, { schema: z.array(Order) })
}

export const fetchOrder = (id: string) => http.get(`/orders/${id}`, { schema: OrderDetail })

export interface NewOrderBody {
  client_id: string
  product_id: string
  tier: 'standard' | 'priority' | 'rush'
  county_id?: string
  client_file_number?: string
  property_street: string
  property_city: string
  property_state: string
}

export const createOrder = (body: NewOrderBody) => http.post('/orders/add', body, { schema: OrderDetail })

export interface Seen {
  expected_status: string
  lock_version: number
}

export const moveOrder = (id: string, body: Seen & { to: string; reason?: string; note?: string; delivery_method?: string; waiting_on?: WaitingOn }) =>
  http.post(`/orders/${id}/move`, body, { schema: Order })

export const cancelOrder = (id: string, body: Seen & { reason: string; note?: string }) =>
  http.post(`/orders/${id}/cancel`, body, { schema: Order })

export const startWork = (id: string, stage: string) => http.post(`/orders/${id}/stages/${stage}/start`, undefined, { schema: Order })

export const pauseWork = (id: string, stage: string) => http.post(`/orders/${id}/stages/${stage}/pause`, undefined, { schema: Order })

export const reopenOrder = (id: string, body: Seen & { reason: string; to?: string; note?: string }) =>
  http.post(`/orders/${id}/reopen`, body, { schema: Order })

export const addNote = (id: string, body: string) => http.post(`/orders/${id}/notes/add`, { body }, { schema: Note })

export const removeNote = (id: string, noteId: string) => http.post(`/orders/${id}/notes/${noteId}/remove`)

export const addCost = (id: string, body: { description: string; amount: string; billable: boolean }) =>
  http.post(`/orders/${id}/costs/add`, body, { schema: Cost })

export const removeCost = (id: string, costId: string) => http.post(`/orders/${id}/costs/${costId}/remove`)

export interface OrderEdit {
  client_file_number?: string
  property_street?: string
  property_city?: string
  property_state?: string
  property_zip?: string
  parcel_number?: string
  effective_on?: string
  instructions?: string
  buyers?: string[]
  sellers?: string[]
}

export const changeOrder = (id: string, body: Seen & OrderEdit) => http.post(`/orders/${id}/change`, body, { schema: OrderDetail })
