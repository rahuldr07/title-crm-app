import { z } from 'zod/mini'
import { http } from '@/shared/lib/http/client'

const Kind = z.enum(['security_events', 'audit_log', 'auth_emails', 'login_challenges', 'account_links', 'notifications', 'inbound_email'])
const RequestKind = z.enum(['access', 'correction', 'erasure'])
const RequestStatus = z.enum(['open', 'completed', 'refused', 'cancelled'])

const Retention = z.object({
  kind: Kind,
  keep_days: z.number(),
  minimum_days: z.number(),
  default_days: z.number(),
  customised: z.boolean(),
  enforced: z.boolean(),
})

const Run = z.object({
  id: z.string(),
  started_at: z.string(),
  finished_at: z.string(),
  counts: z.record(z.string(), z.unknown()),
  batches: z.number(),
  truncated: z.boolean(),
})

const Request = z.object({
  id: z.string(),
  kind: RequestKind,
  status: RequestStatus,
  subject_account_id: z.nullable(z.string()),
  subject_staff_member_id: z.nullable(z.string()),
  subject_name: z.nullable(z.string()),
  requested_by_id: z.string(),
  filed_at: z.string(),
  note: z.nullable(z.string()),
  changes: z.nullable(z.record(z.string(), z.nullable(z.string()))),
  decided_by_id: z.nullable(z.string()),
  decided_at: z.nullable(z.string()),
  decision_note: z.nullable(z.string()),
  result: z.nullable(z.record(z.string(), z.unknown())),
})

const Export = z.object({
  request_id: z.string(),
  generated_at: z.string(),
  sealed_values_included: z.boolean(),
  sections: z.record(z.string(), z.unknown()),
})

const Processed = z.object({ request: Request, export: z.nullable(Export) })

export type RetentionKind = z.infer<typeof Kind>
export type RequestKindCode = z.infer<typeof RequestKind>
export type RequestStatusCode = z.infer<typeof RequestStatus>
export type WireRetention = z.infer<typeof Retention>

export const fetchRetention = () => http.get('/privacy/retention', { schema: z.array(Retention) })
export const changeRetention = (kind: RetentionKind, keep_days: number) =>
  http.post('/privacy/retention/change', { kind, keep_days }, { schema: z.array(Retention) })
export const fetchRuns = () => http.get('/privacy/retention/runs', { schema: z.array(Run) })
export const runRetention = () => http.post('/privacy/retention/run')
export const fetchRequests = () => http.get('/privacy/requests', { schema: z.array(Request) })
export const addRequest = (body: { kind: RequestKindCode; note?: string; subject_staff_member_id?: string }) =>
  http.post('/privacy/requests/add', body, { schema: Request })
export const cancelRequest = (id: string) => http.post(`/privacy/requests/${id}/cancel`, undefined, { schema: Request })
export const processRequest = (id: string, decision: 'complete' | 'refuse', note?: string) =>
  http.post(`/privacy/requests/${id}/process`, { decision, ...(note ? { note } : {}) }, { schema: Processed })
export const fetchExport = (id: string) => http.post(`/privacy/requests/${id}/download`, undefined, { schema: Export })
