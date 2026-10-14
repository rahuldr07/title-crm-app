import { z } from 'zod/mini'
import { http } from '@/shared/lib/http/client'
import type { NewOrderBody } from './orders.api'

const Assignee = z.object({
  stage: z.string(),
  placed: z.boolean(),
  account_id: z.nullable(z.string()),
  name: z.nullable(z.string()),
  day: z.nullable(z.string()),
  reason: z.nullable(z.string()),
  cause: z.nullable(z.string()),
  detail: z.nullable(z.string()),
  trace: z.array(z.record(z.string(), z.unknown())),
})

const Link = z.object({
  kind: z.string(),
  url: z.nullable(z.string()),
  health: z.string(),
  last_checked_at: z.nullable(z.string()),
})

const County = z.object({
  county_id: z.string(),
  state: z.string(),
  name: z.string(),
  exists: z.boolean(),
  links: z.array(Link),
  failing: z.number(),
  healthy: z.boolean(),
})

const Pricing = z.object({
  fee: z.string(),
  breakdown: z.record(z.string(), z.unknown()),
})

const Preview = z.object({
  received_at: z.string(),
  tier: z.enum(['standard', 'priority', 'rush']),
  promise_hours: z.number(),
  turnaround_hours: z.number(),
  due_at: z.string(),
  due_client: z.string(),
  client_zone: z.string(),
  due_staff: z.string(),
  staff_zone: z.string(),
  pricing: z.nullable(Pricing),
  checkpoints: z.record(z.string(), z.string()),
  assignees: z.array(Assignee),
  first_assignee: z.nullable(Assignee),
  county: z.nullable(County),
})

export type WirePreview = z.infer<typeof Preview>

export const previewOrder = (body: NewOrderBody) => http.post('/orders/preview', body, { schema: Preview })
