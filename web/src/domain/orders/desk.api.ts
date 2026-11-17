import { z } from 'zod/mini'
import { http } from '@/shared/lib/http/client'

const DeskWork = z.object({
  order_id: z.string(),
  number: z.string(),
  address: z.string(),
  stage: z.string(),
  since: z.string(),
  checkpoint_at: z.nullable(z.string()),
})

const DeskPersonSchema = z.object({
  account_id: z.string(),
  name: z.string(),
  department_ids: z.array(z.string()),
  state: z.enum(['working', 'idle', 'waiting', 'done', 'off', 'leave']),
  working: z.nullable(DeskWork),
  last_action_at: z.nullable(z.string()),
  last_action: z.nullable(z.string()),
  to_do: z.number(),
  behind: z.number(),
  finished_today: z.number(),
})

const Desk = z.object({
  as_of: z.string(),
  departments: z.array(z.object({ id: z.string(), name: z.string() })),
  people: z.array(DeskPersonSchema),
})

export type DeskPerson = z.infer<typeof DeskPersonSchema>
export type DeskState = DeskPerson['state']

export const fetchDesk = (departmentId?: string) =>
  http.get(departmentId ? `/orders/desk?department_id=${encodeURIComponent(departmentId)}` : '/orders/desk', { schema: Desk, poll: true })

const TimeWorkedRow = z.object({ person_id: z.string(), stage: z.string(), seconds: z.number(), spans: z.number(), orders: z.number() })

export type TimeWorked = z.infer<typeof TimeWorkedRow>

export const fetchTimeWorked = (w: { since?: string; until?: string; person_id?: string }) => {
  const q = new URLSearchParams(Object.entries(w).filter((e): e is [string, string] => !!e[1]))
  return http.get(`/orders/time-worked${q.size ? `?${q.toString()}` : ''}`, { schema: z.array(TimeWorkedRow) })
}
