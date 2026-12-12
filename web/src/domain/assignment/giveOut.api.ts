import { z } from 'zod/mini'
import { http } from '@/shared/lib/http/client'

const Tier = z.enum(['standard', 'priority', 'rush'])
const Stage = z.enum(['search', 'search_qc', 'typing', 'typing_qc', 'rts'])
const maybe = z.nullable(z.string())

const WaitingOrder = z.object({
  order_id: z.string(),
  number: z.string(),
  client_name: z.string(),
  product_name: z.string(),
  tier: Tier,
  received_at: z.string(),
  due_at: z.string(),
  address: z.string(),
})

const Waiting = z.object({ orders: z.array(WaitingOrder), total: z.number() })

const PlacementStep = z.object({ rule: z.string(), left: z.number(), note: z.string() })

const GiveOutStage = z.object({
  stage: Stage,
  checkpoint_at: z.string(),
  department_name: maybe,
  person_id: maybe,
  person_name: maybe,
  level_name: maybe,
  load: z.nullable(z.number()),
  target: z.nullable(z.number()),
  day: maybe,
  reason: maybe,
  cause: maybe,
  advice: maybe,
  trace: z.array(PlacementStep),
})

const GiveOutOrder = z.object({
  order_id: z.string(),
  number: z.string(),
  client_name: z.string(),
  product_name: z.string(),
  tier: Tier,
  due_at: z.string(),
  stages: z.array(GiveOutStage),
})

const GiveOut = z.object({ orders: z.array(GiveOutOrder), skipped: z.array(z.string()) })

const GivenRow = z.object({
  order_id: z.string(),
  number: z.string(),
  client_name: z.string(),
  product_name: z.string(),
  tier: Tier,
  due_at: z.string(),
  stage: Stage,
  department_id: z.string(),
  department_name: z.string(),
  department_order: z.number(),
  person_id: z.string(),
  person_name: z.string(),
  level_name: maybe,
  source: z.string(),
  placed_by_name: maybe,
  placed_at: z.string(),
  reason: maybe,
  trace: z.array(PlacementStep),
})

const GivenPerson = z.object({
  person_id: z.string(),
  staff_member_id: maybe,
  person_name: z.string(),
  level_name: maybe,
  count: z.number(),
  load: z.number(),
  target: z.nullable(z.number()),
})

const Given = z.object({ day: z.string(), rows: z.array(GivenRow), people: z.array(GivenPerson) })

export type WireTier = z.infer<typeof Tier>
export type WireStep = z.infer<typeof PlacementStep>
export type WireGiveOut = z.infer<typeof GiveOut>
export type WireGiven = z.infer<typeof Given>

export const fetchWaiting = () => http.get('/assignment/waiting', { schema: Waiting })
export const previewGiveOut = (ids: readonly string[]) => http.post('/assignment/give-out/preview', { order_ids: ids }, { schema: GiveOut })
export const giveOut = (ids: readonly string[]) => http.post('/assignment/give-out', { order_ids: ids }, { schema: GiveOut })
export const fetchGiven = (day: string) => http.get(`/assignment/given?day=${encodeURIComponent(day)}`, { schema: Given })
