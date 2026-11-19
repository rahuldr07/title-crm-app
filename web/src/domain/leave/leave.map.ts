import { addDays, dayDate, dayLabel } from '@/shared/lib/ist'
import type { ChipKind } from '@/data/types'
import type { AccrualCode, CoverModeCode, HalfDayCode, RequestBody, RequestStatus, TypeBody, WireBalance, WireCalendar, WireLeavePolicy, WirePreview, WireRequest } from './leave.api'

export const daysText = (v: string): string => {
  const n = Number(v)
  if (!Number.isFinite(n)) return v
  return Number.isInteger(n) ? String(n) : String(n)
}

export const plural = (n: number | string, word: string): string => `${daysText(String(n))} ${word}${Number(n) === 1 ? '' : 's'}`

export const STATUS: Record<RequestStatus, [label: string, kind: ChipKind]> = {
  waiting: ['Waiting', 'r'],
  approved: ['Approved', 'v'],
  declined: ['Declined', 'd'],
  cancelled: ['Canceled', 'n'],
}

export const COVER_MODE: Record<CoverModeCode, [label: string, detail: string]> = {
  warn: ['Warn only', 'Tell them, let them send it anyway. The approver decides.'],
  ask_reason: ['Ask for a reason', 'They may still send it, but must say why the department can manage. That reason reaches the approver.'],
  block: ['Do not allow it', 'The request cannot be sent while cover would fall below the minimum.'],
}

export const ACCRUAL: Record<AccrualCode, string> = { none: 'Not accrued', monthly: 'Earned monthly', annual: 'Granted each year' }

export const spanText = (r: Pick<WireRequest, 'starts_on' | 'ends_on' | 'half_day'>): string => {
  const base = r.starts_on === r.ends_on ? dayLabel(r.starts_on) : `${dayLabel(r.starts_on)} – ${dayLabel(r.ends_on)}`
  return r.half_day ? `${base} (${r.half_day} half)` : base
}

export type RequestFilterKey = 'waiting' | 'approved' | 'declined' | 'all'

export const matches = (filter: RequestFilterKey, r: Pick<WireRequest, 'status'>): boolean => filter === 'all' || r.status === filter

export const countBy = (list: readonly Pick<WireRequest, 'status'>[], s: RequestStatus): number => list.filter((r) => r.status === s).length

export interface RequestInput {
  typeId: string
  from: string
  to: string
  half: '' | HalfDayCode
  reason: string
  cover: string
  document: string
}

export function requestProblem(v: RequestInput): string | null {
  if (!v.typeId) return 'Choose the kind of leave.'
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v.from)) return 'Choose the first day.'
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v.to)) return 'Choose the last day.'
  if (v.to < v.from) return 'The last day is before the first.'
  if (v.half && v.from !== v.to) return 'A half day is one day, so the first and last day must match.'
  if (!v.reason.trim()) return 'Say why, so the approver can decide.'
  return null
}

export function previewBody(v: RequestInput): RequestBody {
  return {
    leave_type_id: v.typeId,
    starts_on: v.from,
    ends_on: v.to,
    ...(v.half ? { half_day: v.half } : {}),
    ...(v.cover.trim() ? { cover_reason: v.cover.trim() } : {}),
    ...(v.document.trim() ? { document_ref: v.document.trim() } : {}),
  }
}

export const requestBody = (v: RequestInput): RequestBody & { reason: string } => ({ ...previewBody(v), reason: v.reason.trim() })

export const previewReady = (v: RequestInput): boolean => !!v.typeId && /^\d{4}-\d{2}-\d{2}$/.test(v.from) && /^\d{4}-\d{2}-\d{2}$/.test(v.to) && v.to >= v.from && (!v.half || v.from === v.to)

export interface PreviewNote {
  kind: 'v' | 'r' | 'd' | 'plain'
  title?: string
  body: string
}

export function previewNotes(p: WirePreview, typeName: string): PreviewNote[] {
  const notes: PreviewNote[] = []
  for (const x of p.problems) notes.push({ kind: 'd', body: x.detail })
  if (p.available !== null && p.remaining !== null) {
    notes.push(
      Number(p.unpaid_days) > 0
        ? { kind: 'd', title: `${plural(p.unpaid_days, 'day')} beyond your balance`, body: `${daysText(p.available)} left. The excess is taken as unpaid leave and shows on your payslip as a deduction.` }
        : { kind: 'v', body: `${plural(p.remaining, 'day')} of ${typeName.toLowerCase()} would remain.` },
    )
  }
  if (p.too_long) notes.push({ kind: 'r', title: 'A long stretch', body: 'This is longer than the normal maximum. Send it if you need to, but talk to your manager as well.' })
  if (p.short_notice) notes.push({ kind: 'r', title: `Short notice, against ${p.notice_days} days normally expected`, body: 'Allowed, and the approver will see that it was short notice.' })
  if (p.needs_document) notes.push({ kind: 'r', title: 'A document is needed', body: 'Add a reference to the document (a medical note, for example) below.' })
  for (const c of p.cover) {
    if (c.short) {
      notes.push({
        kind: Number(c.left) <= 0 ? 'd' : 'r',
        title: Number(c.left) <= 0 ? `${c.department_name} would have nobody working` : `${c.department_name} would be down to ${daysText(c.left)} of ${c.team}`,
        body: `The policy asks for at least ${c.minimum} working. ${COVER_MODE[c.mode][1]}`,
      })
    } else {
      notes.push({ kind: 'plain', body: `${c.department_name} keeps ${daysText(c.left)} of ${c.team}, within policy.` })
    }
  }
  return notes
}

export function mayCancel(r: Pick<WireRequest, 'can_cancel' | 'status' | 'starts_on'>, today: string): { ok: boolean; started: boolean } {
  return { ok: r.can_cancel, started: r.status === 'approved' && r.starts_on <= today }
}

export function balanceDetail(b: Pick<WireBalance, 'taken' | 'pending' | 'earned' | 'expired' | 'is_comp_off'>): string {
  const parts = [`${daysText(b.taken)} taken`]
  if (Number(b.pending)) parts.push(`${daysText(b.pending)} pending`)
  if (Number(b.expired)) parts.push(`${daysText(b.expired)} expired`)
  return `${parts.join(' · ')}${b.is_comp_off ? '' : ` of ${daysText(b.earned)} earned`}`
}

export function dayMap(cal: WireCalendar): Map<string, WireCalendar['entries']> {
  const by = new Map<string, WireCalendar['entries']>()
  for (const e of cal.entries) {
    if (e.status !== 'approved') continue
    for (let d = e.starts_on; d <= e.ends_on; d = addDays(d, 1)) by.set(d, [...(by.get(d) ?? []), e])
  }
  return by
}

export function monthGrid(first: string): string[] {
  const start = dayDate(first)
  const lead = start.getDay()
  const [y, m] = first.split('-').map(Number)
  const length = new Date(y ?? 1970, m ?? 1, 0).getDate()
  const cells = Math.ceil((length + lead) / 7) * 7
  const from = addDays(first, -lead)
  return Array.from({ length: cells }, (_, i) => addDays(from, i))
}

const shortName = (n: string) => {
  const [first, ...rest] = n.split(' ')
  const last = rest[rest.length - 1]
  return last ? `${first} ${last[0]}` : (first ?? '')
}

export function calendarCells({ grid, first, today, selected, by, holidays }: { grid: readonly string[]; first: string; today: string; selected: string; by: Map<string, WireCalendar['entries']>; holidays: ReadonlySet<string> }) {
  return grid.map((day) => {
    const off = by.get(day) ?? []
    const wd = dayDate(day).getDay()
    const names = [...new Set(off.map((e) => shortName(e.full_name)))]
    return {
      key: day,
      n: Number(day.slice(8)),
      out: day.slice(0, 7) !== first.slice(0, 7),
      off: wd === 0 || wd === 6,
      today: day === today,
      selected: day === selected,
      label: `${dayLabel(day)} — ${off.length ? `${off.length} on leave` : 'nobody on leave'}${holidays.has(day) ? ', holiday' : ''}`,
      holiday: holidays.has(day) ? 'Holiday' : undefined,
      text: names.length === 1 ? names[0] : names.length === 2 ? `${names[0]} +1` : `${names.length} people`,
      dots: off.slice(0, 5).map((e) => ({ key: e.request_id, colour: 'var(--primary)' })),
    }
  })
}

export const stepMonth = (day: string, n: number): string => {
  const [y, m] = day.split('-').map(Number)
  const t = new Date(Date.UTC(y ?? 1970, (m ?? 1) - 1 + n, 1))
  return `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, '0')}-01`
}

export const WEEKDAY_BITS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const

export const offDays = (mask: number): string[] => WEEKDAY_BITS.filter((_, i) => (mask >> i) & 1)

export const maskFrom = (on: readonly boolean[]): number => on.reduce((m, v, i) => (v ? m | (1 << i) : m), 0)

export interface PolicyInput {
  yearStart: string
  notice: string
  longest: string
  half: boolean
  cover: string
  mode: CoverModeCode
  offs: boolean[]
  excludeOffs: boolean
  excludeHolidays: boolean
  backdate: string
  threshold: string
  window: string
  maxDays: string
  compHalf: string
  compFull: string
  daysPerMonth: string
}

export const policyInput = (p: WireLeavePolicy): PolicyInput => ({
  yearStart: String(p.year_start_month),
  notice: String(p.notice_days),
  longest: String(p.longest_request_days),
  half: p.allows_half_days,
  cover: String(p.minimum_cover),
  mode: p.cover_mode,
  offs: WEEKDAY_BITS.map((_, i) => ((p.weekly_off_mask >> i) & 1) === 1),
  excludeOffs: p.exclude_weekly_offs,
  excludeHolidays: p.exclude_holidays,
  backdate: String(p.backdate_days),
  threshold: String(p.pattern_threshold),
  window: String(p.pattern_window_days),
  maxDays: String(p.pattern_max_days),
  compHalf: String(p.comp_half_minutes),
  compFull: String(p.comp_full_minutes),
  daysPerMonth: p.days_per_month,
})

const whole = (v: string, lo: number, hi: number): boolean => /^\d+$/.test(v.trim()) && Number(v) >= lo && Number(v) <= hi

export const DAYS_PER_MONTH_MESSAGE = 'Leave days per month is a number from 0 to 30 in steps of 0.5, like 1 or 1.5.'

export const daysPerMonthOk = (n: number): boolean => Number.isFinite(n) && n >= 0 && n <= 30 && Number.isInteger(n * 2)

export function policyProblem(v: PolicyInput): string | null {
  if (!/^\d{1,2}(\.\d+)?$/.test(v.daysPerMonth.trim()) || !daysPerMonthOk(Number(v.daysPerMonth))) return DAYS_PER_MONTH_MESSAGE
  if (!whole(v.yearStart, 1, 12)) return 'The leave year starts in a month from 1 to 12.'
  if (!whole(v.notice, 0, 90)) return 'Notice is whole days, from 0 to 90.'
  if (!whole(v.longest, 1, 366)) return 'The longest request is whole days, from 1 to 366.'
  if (!whole(v.cover, 0, 1000)) return 'Minimum cover is a whole number of people.'
  if (!whole(v.backdate, 0, 366)) return 'Filing after the fact is whole days, from 0 to 366.'
  if (!whole(v.threshold, 1, 1000)) return 'The pattern threshold is a whole number of absences, from 1 to 1000.'
  if (!whole(v.window, 7, 732)) return 'The pattern window is whole days, from 7 to 732.'
  if (!whole(v.maxDays, 1, 10)) return 'The longest absence that counts as a pattern is 1 to 10 days.'
  if (!whole(v.compHalf, 30, 960)) return 'A half compensatory day needs 30 to 960 minutes of work.'
  if (!whole(v.compFull, 30, 1440)) return 'A full compensatory day needs 30 to 1440 minutes of work.'
  if (Number(v.compFull) < Number(v.compHalf)) return 'A full compensatory day needs at least as long as a half day.'
  return null
}

export const policyBody = (v: PolicyInput, version: number): WireLeavePolicy => ({
  version,
  year_start_month: Number(v.yearStart),
  notice_days: Number(v.notice),
  longest_request_days: Number(v.longest),
  allows_half_days: v.half,
  minimum_cover: Number(v.cover),
  cover_mode: v.mode,
  weekly_off_mask: maskFrom(v.offs),
  exclude_weekly_offs: v.excludeOffs,
  exclude_holidays: v.excludeHolidays,
  backdate_days: Number(v.backdate),
  pattern_threshold: Number(v.threshold),
  pattern_window_days: Number(v.window),
  pattern_max_days: Number(v.maxDays),
  comp_half_minutes: Number(v.compHalf),
  comp_full_minutes: Number(v.compFull),
  days_per_month: v.daysPerMonth.trim(),
})

export interface TypeInput {
  code: string
  name: string
  description: string
  paid: boolean
  half: boolean
  document: boolean
  documentAfter: string
  perYear: string
  accrual: AccrualCode
  carry: string
  encashable: boolean
  compOff: boolean
  expires: string
}

const DECIMAL = /^\d{1,3}(\.\d{1,2})?$/

export function typeProblem(v: TypeInput, existing: boolean): string | null {
  if (!existing && !/^[a-z][a-z0-9_]{1,39}$/.test(v.code.trim())) return 'The code is 2 to 40 lower case letters, digits or underscores, starting with a letter.'
  if (!v.name.trim()) return 'A kind of leave needs a name.'
  if (!DECIMAL.test(v.perYear.trim()) || Number(v.perYear) > 366) return 'Days per year is a number up to 366, like 12 or 7.5.'
  if (!DECIMAL.test(v.carry.trim()) || Number(v.carry) > 366) return 'Carry forward is a number of days up to 366.'
  if (!whole(v.documentAfter, 0, 366)) return 'Document after is whole days, from 0 to 366.'
  if (v.compOff && (v.accrual !== 'none' || Number(v.perYear) !== 0)) return 'Compensatory leave is earned by work, not granted by the year.'
  if (!v.compOff && v.accrual === 'none' && Number(v.perYear) !== 0) return 'A yearly quota needs an accrual of monthly or annual.'
  if (!v.compOff && v.accrual !== 'none' && Number(v.perYear) === 0) return 'An accrual needs a yearly quota.'
  if (v.compOff && v.expires.trim() && !whole(v.expires, 1, 3650)) return 'Expiry is whole days, from 1 to 3650.'
  return null
}

const fixed = (v: string): string => (v.includes('.') ? v.trim() : `${v.trim()}.00`)

export function typeBody(v: TypeInput): TypeBody {
  return {
    name: v.name.trim(),
    ...(v.description.trim() ? { description: v.description.trim() } : {}),
    paid: v.paid,
    half_day_allowed: v.half,
    requires_document: v.document,
    document_after_days: Number(v.documentAfter),
    days_per_year: fixed(v.perYear),
    accrual: v.accrual,
    carry_forward_cap: fixed(v.carry),
    encashable: v.encashable,
    ...(v.compOff && v.expires.trim() ? { expires_after_days: Number(v.expires) } : {}),
  }
}

export function adjustmentProblem(v: { who: string; typeId: string; day: string; days: string; reason: string }): string | null {
  if (!v.who) return 'Choose whose balance changes.'
  if (!v.typeId) return 'Choose the kind of leave.'
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v.day)) return 'Choose the day it takes effect.'
  const n = Number(v.days)
  if (!/^-?\d{1,3}(\.\d{1,2})?$/.test(v.days.trim()) || n === 0 || Math.abs(n) > 366) return 'Days is a number other than zero, like 2 or −1.5.'
  if (!v.reason.trim()) return 'Say why the balance is changing.'
  return null
}

export const compOffState = (s: string): [string, ChipKind] =>
  s === 'approved' ? ['Approved', 'v'] : s === 'declined' ? ['Declined', 'd'] : s === 'waiting' ? ['Waiting', 'r'] : s === 'cancelled' ? ['Canceled', 'n'] : [`${s.slice(0, 1).toUpperCase()}${s.slice(1)}`, 'n']

export const compKindText = (k: 'rest_day' | 'holiday' | 'overtime'): string => (k === 'rest_day' ? 'Worked a rest day' : k === 'holiday' ? 'Worked a holiday' : 'Worked overtime')

const SLICE_NAME: Record<string, string> = {
  types: 'kinds of leave',
  policy: 'the policy',
  balances: 'balances',
  requests: 'requests',
  compOffs: 'comp-offs',
  coverRules: 'department cover rules',
  patterns: 'absence patterns',
}

export const unreadNames = (slices: readonly string[]): string => slices.map((k) => SLICE_NAME[k] ?? k).join(', ')
