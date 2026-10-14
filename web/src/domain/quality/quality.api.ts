import { z } from 'zod/mini'
import { http } from '@/shared/lib/http/client'

const Stage = z.enum(['search', 'typing'])

const Revision = z.object({
  revision: z.number(),
  rater_id: z.string(),
  accuracy: z.number(),
  completeness: z.number(),
  format: z.number(),
  overall: z.string(),
  defect: z.boolean(),
  note: z.nullable(z.string()),
  rated_at: z.string(),
})

const Rating = z.object({
  id: z.string(),
  order_id: z.string(),
  stage: Stage,
  rated_id: z.string(),
  rater_id: z.string(),
  accuracy: z.number(),
  completeness: z.number(),
  format: z.number(),
  overall: z.string(),
  defect: z.boolean(),
  lowest_criterion: z.nullable(z.string()),
  note: z.nullable(z.string()),
  rated_at: z.string(),
  revision: z.number(),
  revisions: z.array(Revision),
})

const Settings = z.object({ rating_required: z.boolean(), defect_threshold: z.number() })

const Figures = {
  count: z.number(),
  accuracy: z.nullable(z.string()),
  completeness: z.nullable(z.string()),
  format: z.nullable(z.string()),
  overall: z.nullable(z.string()),
  defects: z.number(),
  defect_rate: z.nullable(z.string()),
}

const Person = z.object({ person_id: z.string(), ...Figures })
const Department = z.object({ department: Stage, ...Figures })
const Client = z.object({ client_id: z.string(), ...Figures })

const Entry = z.object({
  id: z.string(),
  order_id: z.string(),
  order_number: z.string(),
  client_id: z.string(),
  stage: Stage,
  rated_id: z.string(),
  rater_id: z.string(),
  accuracy: z.number(),
  completeness: z.number(),
  format: z.number(),
  overall: z.string(),
  defect: z.boolean(),
  lowest_criterion: z.nullable(z.string()),
  note: z.nullable(z.string()),
  rated_at: z.string(),
})

export type WireRating = z.infer<typeof Rating>
export type WireEntry = z.infer<typeof Entry>
export type RatedStage = z.infer<typeof Stage>

export interface Window {
  since?: string
  until?: string
  stage?: RatedStage
  person_id?: string
  limit?: number
}

const query = (w: Window): string => {
  const q = new URLSearchParams()
  for (const [k, v] of Object.entries(w)) if (v !== undefined) q.set(k, String(v))
  const text = q.toString()
  return text ? `?${text}` : ''
}

export const fetchRatings = (orderId: string) => http.get(`/orders/${orderId}/ratings`, { schema: z.array(Rating) })

export interface RatingBody {
  stage: RatedStage
  accuracy: number
  completeness: number
  format: number
  note?: string
}

export const rateOrder = (orderId: string, body: RatingBody) => http.post(`/orders/${orderId}/ratings/rate`, body, { schema: Rating })

export const fetchQualitySettings = () => http.get('/quality/settings', { schema: Settings })
export const fetchQualityPeople = (w: Window) => http.get(`/quality/people${query(w)}`, { schema: z.array(Person) })
export const fetchQualityDepartments = (w: Window) => http.get(`/quality/departments${query(w)}`, { schema: z.array(Department) })
export const fetchQualityClients = (w: Window) => http.get(`/quality/clients${query(w)}`, { schema: z.array(Client) })
export const fetchQualityEntries = (w: Window) => http.get(`/quality/entries${query(w)}`, { schema: z.array(Entry) })
