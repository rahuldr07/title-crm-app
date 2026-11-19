import { addDays, dayDate, istClock, staffZoneName, zoneLabel, zoneOffset } from '@/shared/lib/ist'
import type { ChipKind } from '@/data/types'
import type { Place } from './place'
import type { CorrectionKindCode, DayStatusCode, WireCorrection, WireDay, WireOvertime, WirePunch, WireSwap } from './attendance.api'

export const minutesText = (m: number): string => {
  const h = Math.floor(m / 60)
  const r = m % 60
  return h ? `${h}h ${String(r).padStart(2, '0')}m` : `${r}m`
}

export const DAY_STATUS: Record<DayStatusCode, [label: string, kind: ChipKind]> = {
  rest: ['Rest day', 'n'],
  upcoming: ['Upcoming', 'n'],
  in_progress: ['In', 'v'],
  present: ['Present', 'b'],
  absent: ['Absent', 'd'],
  missing_punch: ['Missing punch', 'r'],
}

export const CORRECTION_KIND: Record<CorrectionKindCode, string> = {
  missed_in: 'Forgot to check in',
  missed_out: 'Forgot to check out',
  no_punch: 'No punches at all',
}

export const zonedInstant = (day: string, hhmm: string, zone: string = staffZoneName()): string => `${day}T${hhmm}:00${zoneOffset(day, hhmm, zone)}`

export const clockOk = (v: string): boolean => /^([01]\d|2[0-3]):[0-5]\d$/.test(v.trim())

export interface CorrectionInput {
  day: string
  kind: CorrectionKindCode
  inAt: string
  outAt: string
  outNextDay?: boolean
  place?: Place | ''
  reason: string
}

const leavesNextDay = (v: CorrectionInput): boolean => {
  if (v.kind === 'missed_in') return false
  if (v.outNextDay) return true
  return v.kind === 'no_punch' && clockOk(v.inAt) && clockOk(v.outAt) && v.outAt.trim() < v.inAt.trim()
}

export function correctionProblem(v: CorrectionInput, today: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v.day)) return 'Choose the day that needs correcting.'
  if (v.day >= today) return 'A correction is for a day that has already passed.'
  const needsIn = v.kind !== 'missed_out'
  const needsOut = v.kind !== 'missed_in'
  const timed = !v.place || !!v.inAt.trim() || !!v.outAt.trim()
  if (timed && needsIn && !clockOk(v.inAt)) return 'Write the time you arrived as hours and minutes, like 09:30.'
  if (timed && needsOut && !clockOk(v.outAt)) return 'Write the time you left as hours and minutes, like 18:30.'
  if (timed && needsIn && needsOut && v.outAt.trim() === v.inAt.trim() && !v.outNextDay) return 'The time you left has to come after the time you arrived.'
  if (!v.reason.trim()) return 'Say what happened, so whoever approves it can decide.'
  return null
}

export function correctionBody(v: CorrectionInput) {
  const timed = !v.place || !!v.inAt.trim() || !!v.outAt.trim()
  const needsIn = timed && v.kind !== 'missed_out'
  const needsOut = timed && v.kind !== 'missed_in'
  return {
    work_on: v.day,
    kind: v.kind,
    ...(needsIn ? { claimed_in_at: zonedInstant(v.day, v.inAt.trim()) } : {}),
    ...(needsOut ? { claimed_out_at: zonedInstant(leavesNextDay(v) ? addDays(v.day, 1) : v.day, v.outAt.trim()) } : {}),
    ...(v.place ? { location: v.place } : {}),
    reason: v.reason.trim(),
  }
}

export function overtimeProblem(v: { day: string; minutes: string; reason: string }, today: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v.day)) return 'Choose the day you worked extra.'
  if (v.day > today) return 'Overtime is claimed for a day that has happened.'
  const n = Number(v.minutes)
  if (!Number.isInteger(n) || n < 1 || n > 960) return 'Write the extra time in whole minutes, between 1 and 960.'
  if (!v.reason.trim()) return 'Say what the extra time was for.'
  return null
}

export function swapProblem(v: { cover: string; day: string; reason: string }, today: string): string | null {
  if (!v.cover) return 'Choose who will cover.'
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v.day)) return 'Choose the day to swap.'
  if (v.day < today) return 'A swap is for today or a day to come.'
  if (!v.reason.trim()) return 'Say why, so your cover and your manager know.'
  return null
}

export const punchAt = (p: Pick<WirePunch, 'punched_at'>): string => istClock(p.punched_at)

export function flagText(p: Pick<WirePunch, 'flag_reason'>): string | null {
  if (p.flag_reason === 'outside_site') return 'Outside every office site'
  if (p.flag_reason === 'no_location') return 'No location shared'
  return null
}

export function dayLine(d: Pick<WireDay, 'status' | 'first_in' | 'last_out' | 'worked_minutes' | 'late_minutes' | 'missing'>): string {
  if (d.status === 'in_progress') return d.first_in ? `In since ${istClock(d.first_in)} ${zoneLabel()}` : 'In'
  if (d.status === 'present') return `${istClock(d.first_in ?? '')} to ${d.last_out ? istClock(d.last_out) : '—'} ${zoneLabel()} · ${minutesText(d.worked_minutes)}${d.late_minutes ? ` · ${d.late_minutes} min late` : ''}`
  if (d.status === 'missing_punch') return `No check-${d.missing ?? 'out'} recorded`
  return DAY_STATUS[d.status][0]
}

export function nextPunch(onTheClock: boolean): 'in' | 'out' {
  return onTheClock ? 'out' : 'in'
}

export const toDecide = (c: readonly WireCorrection[], o: readonly WireOvertime[], s: readonly WireSwap[]): number =>
  [...c, ...o, ...s].filter((x) => x.can_decide).length

export const swapsToAnswer = (swaps: readonly WireSwap[], mineId: string | undefined): WireSwap[] =>
  swaps.filter((s) => s.cover_staff_member_id === mineId && s.cover_response === null && s.decision === null)

export const SWAP_STATE = (s: Pick<WireSwap, 'decision' | 'cover_response'>): [string, ChipKind] => {
  if (s.decision === 'approved') return ['Approved', 'v']
  if (s.decision === 'refused') return ['Declined', 'd']
  if (s.cover_response === 'declined') return ['Cover declined', 'd']
  if (s.cover_response === 'agreed') return ['Waiting on manager', 'r']
  return ['Waiting on cover', 'n']
}

export const DECISION_STATE = (d: 'approved' | 'refused' | null): [string, ChipKind] =>
  d === 'approved' ? ['Approved', 'v'] : d === 'refused' ? ['Declined', 'd'] : ['Waiting', 'r']

export function weekFrom(day: string, n = 7): string[] {
  return [...Array(n)].map((_, i) => addDays(day, i))
}

export const weekdayShort = (day: string): string => ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][dayDate(day).getDay()] ?? ''

export function monthRange(day: string): { first: string; last: string; label: string } {
  const [y, m] = day.split('-')
  const first = `${y}-${m}-01`
  const next = Number(m) === 12 ? `${Number(y) + 1}-01-01` : `${y}-${String(Number(m) + 1).padStart(2, '0')}-01`
  const label = new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric' }).format(dayDate(first))
  return { first, last: addDays(next, -1), label }
}

export function monthTotals(days: readonly WireDay[]) {
  const by = new Map<string, { present: number; home: number; late: number; absent: number; missing: number; worked: number; overtime: number }>()
  for (const d of days) {
    const x = by.get(d.staff_member_id) ?? { present: 0, home: 0, late: 0, absent: 0, missing: 0, worked: 0, overtime: 0 }
    if (d.status === 'present' || d.status === 'in_progress') {
      x.present += 1
      if (d.location === 'home') x.home += 1
    }
    if (d.status === 'absent') x.absent += 1
    if (d.status === 'missing_punch') x.missing += 1
    if (d.late_minutes) x.late += 1
    x.worked += d.worked_minutes
    x.overtime += d.overtime_minutes
    by.set(d.staff_member_id, x)
  }
  return by
}

const SLICE_NAME: Record<string, string> = {
  today: 'your day',
  sites: 'sites',
  shifts: 'shifts',
  settings: 'rules',
  corrections: 'corrections',
  overtime: 'overtime',
  swaps: 'shift swaps',
}

export const unreadNames = (slices: readonly string[]): string => slices.map((k) => SLICE_NAME[k] ?? k).join(', ')
