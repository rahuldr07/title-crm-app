import { z } from 'zod/mini'
import { http } from '@/shared/lib/http/client'

const Dashboard = z.object({
  throughput: z.object({
    received_today: z.number(),
    received_week: z.number(),
    delivered_today: z.number(),
    delivered_week: z.number(),
  }),
  on_time: z.object({
    delivered: z.number(),
    late: z.number(),
    rate_bps: z.nullable(z.number()),
    target_bps: z.number(),
    meets_target: z.nullable(z.boolean()),
  }),
  open_orders: z.number(),
  open_by_status: z.array(z.object({ status: z.string(), count: z.number() })),
  past_due: z.number(),
  due_within_4h: z.number(),
  at_risk: z.number(),
  department_load: z.array(
    z.object({ department_id: z.string(), code: z.string(), name: z.string(), open_orders: z.number(), people: z.number() }),
  ),
  top_clients: z.array(
    z.object({ client_id: z.string(), code: z.string(), name: z.string(), orders: z.number(), revenue: z.nullable(z.string()) }),
  ),
  money: z.nullable(z.object({ open_value: z.string(), delivered_week_value: z.string() })),
})

const Alert = z.object({
  kind: z.enum(['broken_links', 'link_check_due', 'past_due', 'follow_up', 'thin_departments']),
  severity: z.enum(['bad', 'warn']),
  count: z.number(),
  names: z.array(z.string()),
  target: z.string(),
  last_checked_at: z.optional(z.nullable(z.string())),
})

const Badges = z.object({
  past_due: z.nullable(z.number()),
  follow_ups: z.nullable(z.number()),
  broken_links: z.nullable(z.number()),
  unbilled: z.nullable(z.number()),
})

export type WireDashboard = z.infer<typeof Dashboard>
export type WireAlert = z.infer<typeof Alert>
export type WireBadges = z.infer<typeof Badges>

export const fetchDashboard = () => http.get('/dashboard', { schema: Dashboard, poll: true })
export const fetchAlerts = () => http.get('/alerts', { schema: z.array(Alert), poll: true })
export const fetchBadges = () => http.get('/badges', { schema: Badges, poll: true })
