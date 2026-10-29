import { z } from 'zod/mini'
import { http } from '@/shared/lib/http/client'

const Stage = z.object({
  stage: z.string(),
  status: z.string(),
  started_at: z.nullable(z.string()),
  finished_at: z.nullable(z.string()),
  finished_by_id: z.nullable(z.string()),
  checkpoint_at: z.nullable(z.string()),
  assignee_id: z.nullable(z.string()),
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

const Order = z.object({
  id: z.string(),
  number: z.string(),
  client_id: z.string(),
  product_id: z.string(),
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
})

const OrderDetail = z.extend(Order, { events: z.array(Event) })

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

export const moveOrder = (id: string, body: Seen & { to: string; reason?: string; note?: string }) =>
  http.post(`/orders/${id}/move`, body, { schema: Order })

export const cancelOrder = (id: string, body: Seen & { reason: string; note?: string }) =>
  http.post(`/orders/${id}/cancel`, body, { schema: Order })

export const reopenOrder = (id: string, body: Seen & { reason: string; to?: string; note?: string }) =>
  http.post(`/orders/${id}/reopen`, body, { schema: Order })
