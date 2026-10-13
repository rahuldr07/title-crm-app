import { z } from 'zod/mini'
import { http } from '@/shared/lib/http/client'

const Shares = z.object({
  search: z.number(),
  search_qc: z.number(),
  typing: z.number(),
  typing_qc: z.number(),
  rts: z.number(),
})

const Settings = z.object({
  clock_mode: z.enum(['always', 'business_hours']),
  business_start: z.string(),
  business_end: z.string(),
  business_weekdays: z.array(z.number()),
  buffer_bps: z.number(),
  at_risk_bps: z.number(),
  shares: Shares,
  zone: z.string(),
})

const Split = z.object({
  id: z.string(),
  product_id: z.nullable(z.string()),
  tier: z.nullable(z.enum(['standard', 'priority', 'rush'])),
  shares: Shares,
})

const Holiday = z.object({
  id: z.string(),
  day: z.string(),
  name: z.string(),
  calendar: z.enum(['staff', 'client']),
})

export type WireShares = z.infer<typeof Shares>
export type WireSettings = z.infer<typeof Settings>
export type WireSplit = z.infer<typeof Split>
export type WireHoliday = z.infer<typeof Holiday>
export type SettingsChange = Partial<Omit<WireSettings, 'zone'>>

export const fetchSettings = () => http.get('/sla/settings', { schema: Settings })

export const changeSettings = (body: SettingsChange) => http.post('/sla/settings/change', body, { schema: Settings })

export const fetchSplits = () => http.get('/sla/splits', { schema: z.array(Split) })

export const setSplit = (body: { product_id: string; shares: WireShares }) => http.post('/sla/splits/set', body, { schema: Split })

export const removeSplit = (id: string) => http.post(`/sla/splits/${id}/remove`)

export const fetchHolidays = (year: number) => http.get(`/company/holidays?year=${year}`, { schema: z.array(Holiday) })

export const addHoliday = (body: { day: string; name: string; calendar: 'staff' | 'client' }) =>
  http.post('/company/holidays/add', body, { schema: Holiday })

export const removeHoliday = (id: string) => http.post(`/company/holidays/${id}/remove`)
