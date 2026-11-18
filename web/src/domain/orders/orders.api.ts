import { z } from 'zod/mini'
import { http } from '@/shared/lib/http/client'
import type { WaitingOn } from '@/data/workflow'

const STAGES = ['search', 'search_qc', 'typing', 'typing_qc', 'rts'] as const
const WAITING_ON = ['client', 'county', 'lead'] as const
const when = z.nullable(z.string())
const named = z.optional(z.nullable(z.string()))

const Stage = z.object({
  stage: z.enum(STAGES),
  status: z.enum(['unplaced', 'assigned', 'in_progress', 'finished']),
  started_at: when,
  working_since: when,
  finished_at: when,
  finished_by_id: when,
  finished_by_name: named,
  checkpoint_at: when,
  assignee_id: when,
  assignee_name: named,
  planned_on: when,
  placed_by_id: when,
  placed_by_name: named,
  placed_at: when,
  placement_source: when,
  placement_reason: when,
  override_reason: when,
  overridden: z.array(z.string()),
  placement_trace: z.array(z.record(z.string(), z.unknown())),
})

const EVENT_KINDS = ['created', 'moved', 'cancelled', 'reopened', 'rated', 'placed', 'changed', 'work_started', 'work_stopped'] as const

const eventFields = {
  id: z.string(),
  from_status_code: when,
  to_status_code: when,
  reason: when,
  note: when,
  data: z.record(z.string(), z.unknown()),
  actor_id: when,
  occurred_at: z.string(),
}

const Event = z.object({ ...eventFields, kind: z.enum(EVENT_KINDS), actor_name: named })

const Activity = z.object({
  ...eventFields,
  kind: z.string(),
  actor_name: when,
})

const Wait = z.object({
  status: z.string(),
  from_status: z.string(),
  waiting_on: z.nullable(z.enum(WAITING_ON)),
  reason: when,
  started_at: z.string(),
  set_by_id: when,
  set_by_name: when,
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
  client_file_number: when,
  tier: z.enum(['standard', 'priority', 'rush']),
  status: z.string(),
  resume_status: when,
  standing: z.enum(['done', 'canceled', 'paused', 'late', 'soon', 'open']),
  sla_standing: z.nullable(z.enum(['on_track', 'at_risk', 'breached', 'paused'])),
  property_street: z.string(),
  property_city: z.string(),
  property_state: z.string(),
  property_zip: when,
  county_id: when,
  received_at: z.string(),
  promise_hours: z.number(),
  turnaround_hours: z.number(),
  due_at: z.string(),
  paused_at: when,
  delivered_at: when,
  delivery_method: when,
  parcel_number: when,
  effective_on: when,
  instructions: when,
  rate_card_id: when,
  fee: when,
  fee_breakdown: z.nullable(z.record(z.string(), z.unknown())),
  cancelled_at: when,
  cancelled_by_id: when,
  cancel_reason: when,
  cancel_note: when,
  reopened_at: when,
  reopened_by_id: when,
  reopen_reason: when,
  reopen_note: when,
  lock_version: z.number(),
  stages: z.array(Stage),
  waiting: z.optional(z.nullable(Wait)),
  holder_id: named,
  holder_name: named,
  holder_state: z.optional(z.nullable(z.enum(['working', 'idle', 'waiting', 'done', 'off', 'leave']))),
  sent_back: z._default(z.boolean(), false),
  charge_count: z._default(z.number(), 0),
})

const Note = z.object({
  id: z.string(),
  body: z.string(),
  visibility: z._default(z.enum(['internal', 'client_visible']), 'internal'),
  author_id: z.string(),
  author_name: named,
  created_at: z.string(),
})

export const CHARGE_KINDS = ['county_copy', 'certified_copy', 'recording', 'court', 'tax_certificate', 'abstractor', 'courier', 'other'] as const
export const PAID_HOW = ['company_card', 'petty_cash', 'own_money'] as const

const Cost = z.object({
  id: z.string(),
  description: z.string(),
  amount: z.string(),
  billable: z.boolean(),
  kind: z.enum(CHARGE_KINDS),
  payee: when,
  paid_how: z.nullable(z.enum(PAID_HOW)),
  has_receipt: z.boolean(),
  recorded_by_id: when,
  recorded_by_name: named,
  created_at: z.string(),
})

const Viewer = z.object({
  targets: z.array(z.object({ code: z.string(), kind: z.enum(['main', 'exception', 'terminal']), needs_reason: z.boolean(), needs_rating: z.boolean() })),
  may_start: z.boolean(),
  may_note: z.boolean(),
  may_rate: z.boolean(),
  may_add_charge: z.boolean(),
  refusals: z.record(z.string(), z.string()),
})

const OrderDetail = z.extend(Order, {
  events: z.array(Event),
  buyers: z.array(z.string()),
  sellers: z.array(z.string()),
  notes: z.array(Note),
  costs: z.array(Cost),
  activity: z._default(z.array(Activity), []),
  viewer: z.optional(z.nullable(Viewer)),
})

export type WireNote = z.infer<typeof Note>
export type WireCost = z.infer<typeof Cost>
export type WireOrderDetail = z.infer<typeof OrderDetail>

export type WireStage = z.infer<typeof Stage>
export type WireActivity = z.infer<typeof Activity>
export type WireViewer = z.infer<typeof Viewer>
export type ChargeKind = (typeof CHARGE_KINDS)[number]
export type PaidHow = (typeof PAID_HOW)[number]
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

export interface MoveRating {
  score: number
  note?: string
}

export const moveOrder = (id: string, body: Seen & { to: string; reason?: string; note?: string; delivery_method?: string; waiting_on?: WaitingOn; rating?: MoveRating }) =>
  http.post(`/orders/${id}/move`, body, { schema: Order })

export const cancelOrder = (id: string, body: Seen & { reason: string; note?: string }) =>
  http.post(`/orders/${id}/cancel`, body, { schema: Order })

export const startWork = (id: string, stage: string) => http.post(`/orders/${id}/stages/${stage}/start`, undefined, { schema: Order })

export const pauseWork = (id: string, stage: string) => http.post(`/orders/${id}/stages/${stage}/pause`, undefined, { schema: Order })

export const reopenOrder = (id: string, body: Seen & { reason: string; to?: string; note?: string }) =>
  http.post(`/orders/${id}/reopen`, body, { schema: Order })

export const addNote = (id: string, body: string) => http.post(`/orders/${id}/notes/add`, { body }, { schema: Note })

export const removeNote = (id: string, noteId: string) => http.post(`/orders/${id}/notes/${noteId}/remove`)

export interface CostBody {
  description: string
  amount: string
  kind: ChargeKind
  payee?: string
  paid_how?: PaidHow
  has_receipt: boolean
}

export const addCost = (id: string, body: CostBody) =>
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
