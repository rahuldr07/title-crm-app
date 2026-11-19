import { z } from 'zod/mini'
import { http } from '@/shared/lib/http/client'

const Direction = z.enum(['in', 'out'])
const DayStatus = z.enum(['rest', 'upcoming', 'in_progress', 'present', 'absent', 'missing_punch'])
const Decision = z.enum(['approved', 'refused'])
const CorrectionKind = z.enum(['missed_in', 'missed_out', 'no_punch'])
const Location = z.enum(['office', 'home'])

const Site = z.object({ id: z.string(), name: z.string(), latitude: z.number(), longitude: z.number(), radius_metres: z.number() })

const Shift = z.object({
  id: z.string(),
  code: z.string(),
  name: z.string(),
  starts_at: z.string(),
  duration_minutes: z.number(),
  ends_at: z.string(),
  crosses_midnight: z.boolean(),
  colour: z.nullable(z.string()),
})

const Settings = z.object({
  late_grace_minutes: z.number(),
  overtime_min_minutes: z.number(),
  overtime_monthly_cap_minutes: z.number(),
  overtime_needs_approval: z.boolean(),
  overtime_rate_bps: z.number(),
})

const Punch = z.object({
  id: z.string(),
  staff_member_id: z.string(),
  direction: Direction,
  punched_at: z.string(),
  work_on: z.string(),
  source: z.string(),
  site_id: z.nullable(z.string()),
  flag_reason: z.nullable(z.enum(['outside_site', 'no_location'])),
  located: z.boolean(),
})

const Day = z.object({
  staff_member_id: z.string(),
  work_on: z.string(),
  status: DayStatus,
  shift_id: z.nullable(z.string()),
  shift_name: z.nullable(z.string()),
  first_in: z.nullable(z.string()),
  last_out: z.nullable(z.string()),
  worked_minutes: z.number(),
  late_minutes: z.number(),
  overtime_minutes: z.number(),
  missing: z.nullable(Direction),
  flagged: z.boolean(),
  holiday: z.boolean(),
  location: z.nullable(Location),
})

const Today = z.object({ day: Day, punches: z.array(Punch), on_the_clock: z.boolean(), staff_tz: z.string(), last_location: z.nullable(Location) })

const RosterRow = z.object({
  staff_member_id: z.string(),
  full_name: z.string(),
  pattern: z.record(z.string(), z.nullable(z.string())),
  days: z.array(
    z.object({ work_on: z.string(), shift_id: z.nullable(z.string()), source: z.nullable(z.enum(['planned', 'swap', 'change'])), holiday: z.boolean() }),
  ),
})

const Decided = {
  decision: z.nullable(Decision),
  decided_at: z.nullable(z.string()),
  decided_by_id: z.nullable(z.string()),
  decision_note: z.nullable(z.string()),
}

const Correction = z.object({
  id: z.string(),
  staff_member_id: z.string(),
  full_name: z.string(),
  work_on: z.string(),
  kind: CorrectionKind,
  claimed_in_at: z.nullable(z.string()),
  claimed_out_at: z.nullable(z.string()),
  location: z.nullable(Location),
  reason: z.string(),
  can_decide: z.boolean(),
  ...Decided,
})

const Overtime = z.object({
  id: z.string(),
  staff_member_id: z.string(),
  full_name: z.string(),
  work_on: z.string(),
  minutes: z.number(),
  computed_minutes: z.number(),
  reason: z.string(),
  can_decide: z.boolean(),
  ...Decided,
})

const Swap = z.object({
  id: z.string(),
  requester_staff_member_id: z.string(),
  requester_name: z.string(),
  cover_staff_member_id: z.string(),
  cover_name: z.string(),
  work_on: z.string(),
  reason: z.string(),
  cover_response: z.nullable(z.string()),
  cover_responded_at: z.nullable(z.string()),
  can_decide: z.boolean(),
  ...Decided,
})

const Late = z.object({
  staff_member_id: z.string(),
  full_name: z.string(),
  work_on: z.string(),
  shift_name: z.nullable(z.string()),
  due: z.nullable(z.string()),
  arrived: z.string(),
  late_minutes: z.number(),
  reason: z.nullable(z.string()),
  waived: z.boolean(),
})

export type WireSite = z.infer<typeof Site>
export type WireShift = z.infer<typeof Shift>
export type WireSettings = z.infer<typeof Settings>
export type WirePunch = z.infer<typeof Punch>
export type WireDay = z.infer<typeof Day>
export type WireToday = z.infer<typeof Today>
export type WireCorrection = z.infer<typeof Correction>
export type WireOvertime = z.infer<typeof Overtime>
export type WireSwap = z.infer<typeof Swap>
export type LocationCode = z.infer<typeof Location>
export type DayStatusCode = z.infer<typeof DayStatus>
export type CorrectionKindCode = z.infer<typeof CorrectionKind>

const range = (first: string, last: string, extra: Record<string, string> = {}) => `?${new URLSearchParams({ first, last, ...extra }).toString()}`

export const fetchToday = () => http.get('/attendance/today', { schema: Today })
export const fetchSites = () => http.get('/attendance/sites', { schema: z.array(Site) })
export const fetchShifts = () => http.get('/attendance/shifts', { schema: z.array(Shift) })
export const fetchSettings = () => http.get('/attendance/settings', { schema: Settings })
export const fetchDays = (first: string, last: string, who?: string) =>
  http.get(`/attendance/days${range(first, last, who ? { staff_member_id: who } : {})}`, { schema: z.array(Day) })
export const fetchRoster = (first: string, last: string) => http.get(`/attendance/roster${range(first, last)}`, { schema: z.array(RosterRow) })
export const fetchLate = (first: string, last: string, who?: string) =>
  http.get(`/attendance/late${range(first, last, who ? { staff_member_id: who } : {})}`, { schema: z.array(Late) })
export const fetchCorrections = () => http.get('/attendance/corrections', { schema: z.array(Correction) })
export const fetchOvertime = () => http.get('/attendance/overtime', { schema: z.array(Overtime) })
export const fetchSwaps = () => http.get('/attendance/swaps', { schema: z.array(Swap) })

export interface PunchBody {
  direction: 'in' | 'out'
  location?: LocationCode
  location_consent: boolean
  latitude?: number
  longitude?: number
  accuracy_metres?: number
}

export const sendPunch = (body: PunchBody) => http.post('/attendance/punch', body, { schema: Punch })

export const setLocation = (work_on: string, location: LocationCode) => http.post('/attendance/location', { work_on, location })

export interface CorrectionBody {
  work_on: string
  kind: CorrectionKindCode
  claimed_in_at?: string
  claimed_out_at?: string
  location?: LocationCode
  reason: string
}

export const addCorrection = (body: CorrectionBody) => http.post('/attendance/corrections/add', body, { schema: Correction }).then((made) => made.id)
export const decideCorrection = (id: string, decision: 'approved' | 'refused', note?: string) =>
  http.post(`/attendance/corrections/${id}/decide`, { decision, ...(note ? { note } : {}) })

export const addOvertime = (body: { work_on: string; minutes: number; reason: string }) =>
  http.post('/attendance/overtime/add', body, { schema: Overtime }).then((made) => made.id)
export const decideOvertime = (id: string, decision: 'approved' | 'refused', note?: string) =>
  http.post(`/attendance/overtime/${id}/decide`, { decision, ...(note ? { note } : {}) })

export const addSwap = (body: { cover_staff_member_id: string; work_on: string; reason: string }) =>
  http.post('/attendance/swaps/add', body, { schema: Swap }).then((made) => made.id)
export const respondSwap = (id: string, agree: boolean) => http.post(`/attendance/swaps/${id}/respond`, { agree })
export const decideSwap = (id: string, decision: 'approved' | 'refused', note?: string) =>
  http.post(`/attendance/swaps/${id}/decide`, { decision, ...(note ? { note } : {}) })

export const addLateReason = (work_on: string, reason: string) => http.post('/attendance/late/reason', { work_on, reason })
export const waiveLate = (staff_member_id: string, work_on: string, waived: boolean) =>
  http.post('/attendance/late/waive', { staff_member_id, work_on, waived })

export const setEntry = (staff_member_id: string, work_on: string, shift_id: string | null) =>
  http.post('/attendance/roster/entry', { staff_member_id, work_on, shift_id })
export const setPattern = (staff_member_id: string, days: Record<string, string | null>) =>
  http.post('/attendance/roster/pattern', { staff_member_id, days })

export interface SiteBody {
  name?: string
  latitude?: number
  longitude?: number
  radius_metres?: number
}

export const addSite = (body: SiteBody & { name: string; latitude: number; longitude: number }) => http.post('/attendance/sites/add', body, { schema: Site })
export const changeSite = (id: string, body: SiteBody) => http.post(`/attendance/sites/${id}/change`, body, { schema: Site })
export const removeSite = (id: string) => http.post(`/attendance/sites/${id}/remove`)

export interface ShiftBody {
  name?: string
  starts_at?: string
  duration_minutes?: number
  colour?: string
}

export const addShift = (body: ShiftBody & { code: string; name: string; starts_at: string; duration_minutes: number }) =>
  http.post('/attendance/shifts/add', body, { schema: Shift })
export const changeShift = (id: string, body: ShiftBody) => http.post(`/attendance/shifts/${id}/change`, body, { schema: Shift })
export const retireShift = (id: string) => http.post(`/attendance/shifts/${id}/retire`)

export const changeSettings = (body: WireSettings) => http.post('/attendance/settings/change', body, { schema: Settings })
