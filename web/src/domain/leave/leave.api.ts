import { z } from 'zod/mini'
import { http } from '@/shared/lib/http/client'

const Accrual = z.enum(['monthly', 'annual', 'none'])
const CoverMode = z.enum(['warn', 'ask_reason', 'block'])
const Status = z.enum(['waiting', 'approved', 'declined', 'cancelled'])
const Half = z.enum(['first', 'second'])
const Kind = z.enum(['rest_day', 'holiday', 'overtime'])

const Type = z.object({
  id: z.string(),
  code: z.string(),
  name: z.string(),
  description: z.nullable(z.string()),
  paid: z.boolean(),
  half_day_allowed: z.boolean(),
  requires_document: z.boolean(),
  document_after_days: z.number(),
  days_per_year: z.string(),
  accrual: Accrual,
  carry_forward_cap: z.string(),
  is_comp_off: z.boolean(),
  expires_after_days: z.nullable(z.number()),
  encashable: z.boolean(),
  earns_monthly_days: z.boolean(),
  in_use: z.boolean(),
})

const Policy = z.object({
  version: z.number(),
  year_start_month: z.number(),
  notice_days: z.number(),
  longest_request_days: z.number(),
  allows_half_days: z.boolean(),
  minimum_cover: z.number(),
  cover_mode: CoverMode,
  weekly_off_mask: z.number(),
  exclude_weekly_offs: z.boolean(),
  exclude_holidays: z.boolean(),
  backdate_days: z.number(),
  pattern_threshold: z.number(),
  pattern_window_days: z.number(),
  pattern_max_days: z.number(),
  comp_half_minutes: z.number(),
  comp_full_minutes: z.number(),
  days_per_month: z.string(),
})

const CoverRule = z.object({
  department_id: z.string(),
  department_name: z.string(),
  minimum_cover: z.number(),
  cover_mode: CoverMode,
  overridden: z.boolean(),
})

const Balance = z.object({
  leave_type_id: z.string(),
  code: z.string(),
  name: z.string(),
  paid: z.boolean(),
  is_comp_off: z.boolean(),
  year_start: z.nullable(z.string()),
  year_end: z.nullable(z.string()),
  opening: z.string(),
  earned: z.string(),
  taken: z.string(),
  pending: z.string(),
  expired: z.string(),
  left: z.string(),
})

const Balances = z.object({
  staff_member_id: z.string(),
  full_name: z.string(),
  days_per_month: z.string(),
  days_per_month_override: z.nullable(z.string()),
  balances: z.array(Balance),
})

const Cover = z.object({
  department_id: z.string(),
  department_name: z.string(),
  team: z.number(),
  off: z.string(),
  left: z.string(),
  minimum: z.number(),
  mode: CoverMode,
  short: z.boolean(),
  others: z.array(z.string()),
})

const Preview = z.object({
  days: z.string(),
  counted_days: z.array(z.string()),
  unpaid_days: z.string(),
  available: z.nullable(z.string()),
  remaining: z.nullable(z.string()),
  notice_days: z.number(),
  short_notice: z.boolean(),
  too_long: z.boolean(),
  needs_document: z.boolean(),
  needs_cover_reason: z.boolean(),
  blocked: z.boolean(),
  cover: z.array(Cover),
  problems: z.array(z.object({ code: z.string(), detail: z.string() })),
  allowed: z.boolean(),
})

const Request = z.object({
  id: z.string(),
  staff_member_id: z.string(),
  full_name: z.string(),
  leave_type_id: z.string(),
  type_name: z.string(),
  starts_on: z.string(),
  ends_on: z.string(),
  half_day: z.nullable(Half),
  days: z.string(),
  unpaid_days: z.nullable(z.string()),
  reason: z.string(),
  cover_reason: z.nullable(z.string()),
  document_ref: z.nullable(z.string()),
  short_notice: z.boolean(),
  status: Status,
  decided_at: z.nullable(z.string()),
  decided_by_id: z.nullable(z.string()),
  decision_note: z.nullable(z.string()),
  cancelled_at: z.nullable(z.string()),
  created_at: z.string(),
  can_decide: z.boolean(),
  can_cancel: z.boolean(),
})

const Calendar = z.object({
  entries: z.array(
    z.object({
      request_id: z.string(),
      staff_member_id: z.string(),
      full_name: z.string(),
      leave_type_id: z.string(),
      type_name: z.string(),
      starts_on: z.string(),
      ends_on: z.string(),
      half_day: z.nullable(Half),
      days: z.string(),
      status: Status,
    }),
  ),
  holidays: z.array(z.string()),
})

const Pattern = z.object({
  staff_member_id: z.string(),
  full_name: z.string(),
  total: z.number(),
  mondays: z.number(),
  fridays: z.number(),
  holiday_bridges: z.number(),
  flagged: z.boolean(),
  dates: z.array(z.string()),
})

const CompOff = z.object({
  id: z.string(),
  staff_member_id: z.string(),
  full_name: z.string(),
  work_on: z.string(),
  kind: Kind,
  worked_minutes: z.number(),
  days: z.string(),
  reason: z.nullable(z.string()),
  status: z.string(),
  expires_on: z.nullable(z.string()),
  decided_at: z.nullable(z.string()),
  decision_note: z.nullable(z.string()),
  can_decide: z.boolean(),
})

const Eligible = z.object({ work_on: z.string(), kind: Kind, worked_minutes: z.number(), days: z.string() })

export type WireLeaveType = z.infer<typeof Type>
export type WireLeavePolicy = z.infer<typeof Policy>
export type WireCoverRule = z.infer<typeof CoverRule>
export type WireBalance = z.infer<typeof Balance>
export type WireBalances = z.infer<typeof Balances>
export type WirePreview = z.infer<typeof Preview>
export type WireRequest = z.infer<typeof Request>
export type WireCalendar = z.infer<typeof Calendar>
export type WirePattern = z.infer<typeof Pattern>
export type WireCompOff = z.infer<typeof CompOff>
export type WireEligible = z.infer<typeof Eligible>
export type CoverModeCode = z.infer<typeof CoverMode>
export type AccrualCode = z.infer<typeof Accrual>
export type RequestStatus = z.infer<typeof Status>
export type HalfDayCode = z.infer<typeof Half>

export const fetchTypes = () => http.get('/leave/types', { schema: z.array(Type) })
export const fetchPolicy = () => http.get('/leave/policy', { schema: Policy })
export const fetchCoverRules = () => http.get('/leave/cover-rules', { schema: z.array(CoverRule) })
export const fetchBalances = (who?: string) => http.get(`/leave/balances${who ? `?staff_member_id=${who}` : ''}`, { schema: Balances })
export const fetchRequests = () => http.get('/leave/requests', { schema: z.array(Request) })
export const fetchCalendar = (first: string, last: string) =>
  http.get(`/leave/calendar?${new URLSearchParams({ first, last }).toString()}`, { schema: Calendar })
export const fetchPatterns = () => http.get('/leave/patterns', { schema: z.array(Pattern) })
export const fetchCompOffs = () => http.get('/leave/comp-offs', { schema: z.array(CompOff) })
export const fetchEligible = () => http.get('/leave/comp-offs/eligible', { schema: z.array(Eligible) })

export interface RequestBody {
  leave_type_id: string
  starts_on: string
  ends_on: string
  half_day?: HalfDayCode
  cover_reason?: string
  document_ref?: string
}

export const previewRequest = (body: RequestBody) => http.post('/leave/preview', body, { schema: Preview })
export const addRequest = (body: RequestBody & { reason: string }) => http.post('/leave/requests/add', body, { schema: Request }).then((made) => made.id)
export const decideRequest = (id: string, decision: 'approved' | 'declined', note?: string) =>
  http.post(`/leave/requests/${id}/decide`, { decision, ...(note ? { note } : {}) })
export const cancelRequest = (id: string) => http.post(`/leave/requests/${id}/cancel`)
export const claimCompOff = (work_on: string, reason?: string) =>
  http.post('/leave/comp-offs/claim', { work_on, ...(reason ? { reason } : {}) }, { schema: CompOff }).then((made) => made.id)
export const decideCompOff = (id: string, decision: 'approved' | 'declined', note?: string) =>
  http.post(`/leave/comp-offs/${id}/decide`, { decision, ...(note ? { note } : {}) })

export interface TypeBody {
  name?: string
  description?: string
  paid?: boolean
  half_day_allowed?: boolean
  requires_document?: boolean
  document_after_days?: number
  days_per_year?: string
  accrual?: AccrualCode
  carry_forward_cap?: string
  expires_after_days?: number
  encashable?: boolean
}

export const addType = (body: TypeBody & { code: string; name: string; is_comp_off?: boolean }) => http.post('/leave/types/add', body, { schema: Type })
export const installDefaults = () => http.post('/leave/types/install-defaults', undefined, { schema: z.array(Type) })
export const changeType = (id: string, body: TypeBody) => http.post(`/leave/types/${id}/change`, body, { schema: Type })
export const retireType = (id: string) => http.post(`/leave/types/${id}/retire`)
export const changePolicy = (body: WireLeavePolicy) => http.post('/leave/policy/change', body, { schema: Policy })
export const setCoverRule = (body: { department_id: string; minimum_cover?: number; cover_mode?: CoverModeCode }) => http.post('/leave/cover-rules/set', body)
export const setAllowance = (staff_member_id: string, days_per_month: string | null) => http.post('/leave/allowance/set', { staff_member_id, days_per_month })
export const addAdjustment = (body: { staff_member_id: string; leave_type_id: string; effective_on: string; days: string; reason: string }) =>
  http.post('/leave/adjustments/add', body, { schema: z.object({ id: z.string() }) }).then((made) => made.id)

const LeaveDay = z.object({
  staff_member_id: z.string(),
  day: z.string(),
  leave_type_id: z.string(),
  type_name: z.string(),
  weight: z.union([z.number(), z.string()]),
  unpaid: z.union([z.number(), z.string()]),
})

export type WireLeaveDay = z.infer<typeof LeaveDay>

export const fetchLeaveDays = (first: string, last: string, who?: string) =>
  http.get(`/leave/days?${new URLSearchParams({ first, last, ...(who ? { staff_member_id: who } : {}) }).toString()}`, { schema: z.array(LeaveDay) })
