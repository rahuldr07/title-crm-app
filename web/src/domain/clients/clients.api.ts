import { z } from 'zod/mini'
import { http } from '@/shared/lib/http/client'

const Client = z.object({
  id: z.string(),
  code: z.string(),
  name: z.string(),
  active: z.boolean(),
  invoices_every_order: z.boolean(),
  intake_automatic: z.optional(z.boolean()),
  priority_divisor: z.nullable(z.number()),
  rush_divisor: z.nullable(z.number()),
  rush_minimum_hours: z.nullable(z.number()),
  timezone: z.string(),
})

const Product = z.object({
  id: z.string(),
  code: z.string(),
  name: z.string(),
  active: z.boolean(),
})

const RateCard = z.object({
  id: z.string(),
  client_id: z.nullable(z.string()),
  product_id: z.nullable(z.string()),
  effective_from: z.string(),
  amount: z.string(),
  priority_surcharge: z.string(),
  rush_surcharge: z.string(),
})

const PromiseRule = z.object({
  id: z.string(),
  client_id: z.nullable(z.string()),
  product_id: z.nullable(z.string()),
  promise_hours: z.number(),
})

const Status = z.object({
  id: z.string(),
  code: z.string(),
  name: z.string(),
  kind: z.enum(['main', 'exception', 'terminal']),
  position: z.number(),
  pauses_clock: z.boolean(),
  needs_reason: z.boolean(),
  is_locked: z.boolean(),
})

export type WireClient = z.infer<typeof Client>
export type WireProduct = z.infer<typeof Product>
export type WireRate = z.infer<typeof RateCard>
export type WirePromise = z.infer<typeof PromiseRule>
export type WireStatus = z.infer<typeof Status>

export const fetchClients = () => http.get('/clients', { schema: z.array(Client) })

export const addClient = (body: { code: string; name: string; invoices_every_order: boolean }) =>
  http.post('/clients/add', body, { schema: Client })

export const changeClient = (id: string, body: Partial<{ invoices_every_order: boolean; intake_automatic: boolean }>) =>
  http.post(`/clients/${id}/change`, body, { schema: Client })

export const setClientActive = (id: string, active: boolean) =>
  http.post(`/clients/${id}/${active ? 'activate' : 'deactivate'}`, undefined, { schema: Client })

export const fetchProducts = () => http.get('/products', { schema: z.array(Product) })

export const addProduct = (body: { code: string; name: string }) =>
  http.post('/products/add', body, { schema: Product })

export const changeProduct = (id: string, body: { name: string }) =>
  http.post(`/products/${id}/change`, body, { schema: Product })

export const setProductActive = (id: string, active: boolean) =>
  http.post(`/products/${id}/${active ? 'activate' : 'deactivate'}`, undefined, { schema: Product })

export const fetchRateCards = () => http.get('/rate-cards', { schema: z.array(RateCard) })

export const addRateCard = (body: {
  client_id: string | null
  product_id: string | null
  effective_from: string
  amount: string
  priority_surcharge?: string
  rush_surcharge?: string
}) => http.post('/rate-cards/add', body, { schema: RateCard })

export const changeRateCard = (
  id: string,
  body: { amount: string; priority_surcharge?: string; rush_surcharge?: string },
) => http.post(`/rate-cards/${id}/change`, body, { schema: RateCard })

export const removeRateCard = (id: string) => http.post(`/rate-cards/${id}/remove`)

export const fetchPromiseRules = () => http.get('/promise-rules', { schema: z.array(PromiseRule) })

export const addPromiseRule = (body: { client_id: string | null; product_id: string | null; promise_hours: number }) =>
  http.post('/promise-rules/add', body, { schema: PromiseRule })

export const changePromiseRule = (id: string, body: { promise_hours: number }) =>
  http.post(`/promise-rules/${id}/change`, body, { schema: PromiseRule })

export const removePromiseRule = (id: string) => http.post(`/promise-rules/${id}/remove`)

export const fetchStatuses = () => http.get('/statuses', { schema: z.array(Status) })

export const changeStatus = (id: string, body: { name?: string; pauses_clock?: boolean; needs_reason?: boolean }) =>
  http.post(`/statuses/${id}/change`, body, { schema: Status })
