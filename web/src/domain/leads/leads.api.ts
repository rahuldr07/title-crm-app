import { z } from 'zod/mini'
import { http } from '@/shared/lib/http/client'

const Status = z.enum(['new', 'contacted', 'interested', 'not_now', 'won', 'lost'])

const Contact = z.object({
  id: z.string(),
  full_name: z.nullable(z.string()),
  email: z.nullable(z.string()),
  phone: z.nullable(z.string()),
  role: z.nullable(z.string()),
  is_main: z.boolean(),
})

const Lead = z.object({
  id: z.string(),
  company_name: z.string(),
  location_note: z.nullable(z.string()),
  status: Status,
  owner_id: z.nullable(z.string()),
  expected_value: z.nullable(z.string()),
  next_follow_up_on: z.nullable(z.string()),
  flagged: z.boolean(),
  lost_reason: z.nullable(z.string()),
  won_at: z.nullable(z.string()),
  client_id: z.nullable(z.string()),
  last_activity_at: z.string(),
  days_idle: z.number(),
  staleness: z.enum(['ok', 'warn', 'bad']),
  needs_follow_up: z.boolean(),
  main_contact: z.nullable(Contact),
})

const Activity = z.object({
  id: z.string(),
  kind: z.string(),
  summary: z.string(),
  occurred_at: z.string(),
  created_by_id: z.nullable(z.string()),
})

const Detail = z.extend(Lead, {
  notes: z.nullable(z.string()),
  contacts: z.array(Contact),
  activities: z.array(Activity),
})

const Settings = z.object({ stale_warn_days: z.number(), stale_bad_days: z.number() })

const Report = z.object({
  dry_run: z.boolean(),
  rows: z.number(),
  valid: z.number(),
  created: z.number(),
  problems: z.array(z.object({ row: z.number(), company_name: z.nullable(z.string()), errors: z.array(z.string()) })),
})

export type WireLead = z.infer<typeof Lead>
export type WireLeadDetail = z.infer<typeof Detail>
export type WireContact = z.infer<typeof Contact>
export type WireLeadSettings = z.infer<typeof Settings>
export type WireImportReport = z.infer<typeof Report>
export type LeadStatus = z.infer<typeof Status>
export type ActivityKind = 'call' | 'email' | 'meeting' | 'note'

export const fetchLeads = () => http.get('/leads', { schema: z.array(Lead) })
export const fetchLead = (id: string) => http.get(`/leads/${id}`, { schema: Detail })
export const fetchFollowUps = () => http.get('/leads/follow-ups/count', { schema: z.object({ count: z.number() }) })
export const fetchLeadSettings = () => http.get('/leads/settings', { schema: Settings })

export interface ContactBody {
  full_name?: string | null
  email?: string | null
  phone?: string | null
  role?: string | null
  is_main?: boolean
}

export interface LeadBody {
  company_name?: string
  location_note?: string | null
  status?: 'new' | 'contacted' | 'interested' | 'not_now'
  owner_id?: string | null
  expected_value?: string | null
  next_follow_up_on?: string | null
  flagged?: boolean
  notes?: string | null
}

export const createLead = (body: LeadBody & { company_name: string; first_note: string; contacts: ContactBody[] }) =>
  http.post('/leads/add', body, { schema: Detail })
export const changeLead = (id: string, body: LeadBody) => http.post(`/leads/${id}/change`, body, { schema: Detail })
export const addActivity = (id: string, body: { kind: ActivityKind; summary: string }) =>
  http.post(`/leads/${id}/activities/add`, body, { schema: Detail })
export const addContact = (id: string, body: ContactBody) => http.post(`/leads/${id}/contacts/add`, body, { schema: Contact })
export const changeContact = (id: string, contact: string, body: ContactBody) =>
  http.post(`/leads/${id}/contacts/${contact}/change`, body, { schema: Contact })
export const removeContact = (id: string, contact: string) => http.post(`/leads/${id}/contacts/${contact}/remove`)
export const winLead = (id: string, body: { client_code: string; client_name?: string; timezone?: string }) =>
  http.post(`/leads/${id}/win`, body, { schema: Detail })
export const loseLead = (id: string, reason: string) => http.post(`/leads/${id}/lose`, { reason }, { schema: Detail })
export const importLeads = (csv: string, dryRun: boolean) => http.post('/leads/import', { csv, dry_run: dryRun }, { schema: Report })
