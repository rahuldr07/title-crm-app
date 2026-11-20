import { hm, mins } from './workingDay'
import type { DayMark } from '@/data/types'

const DAY = 1440

const since = (from: number, to: number): number => (((to - from) % DAY) + DAY) % DAY

export const clockAt = (m: number): string => `${String(Math.floor(since(0, m) / 60)).padStart(2, '0')}:${String(since(0, m) % 60).padStart(2, '0')}`

export const span = (m: number): string => (m < 60 ? `${m} min` : hm(m))

export const greeting = (hour: number): string => (hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening')

export interface ShiftRule {
  start: number
  length: number
  grace: number
}

export const shiftRule = (from: string, to: string, grace: number): ShiftRule => ({ start: mins(from), length: since(mins(from), mins(to)) || DAY, grace })

export const inShift = (shift: ShiftRule, clock: number): boolean => {
  const d = since(shift.start, clock)
  return d > 0 && d < shift.length
}

export type NotIn = { kind: 'before'; startsIn: number } | { kind: 'late'; late: number; marked: boolean }

export function notIn(shift: ShiftRule, clock: number): NotIn {
  const d = since(shift.start, clock)
  return inShift(shift, clock) ? { kind: 'late', late: d, marked: d > shift.grace } : { kind: 'before', startsIn: since(clock, shift.start) }
}

export function shiftDone(shift: ShiftRule, clock: number): number {
  const d = since(shift.start, clock)
  if (d <= shift.length) return d / shift.length
  return DAY - d < (DAY - shift.length) / 2 ? 0 : 1
}

export interface Clocked {
  in: number
  out: number | null
  breakFrom: number | null
  breaks: number
  now: number
}

export type In = { kind: 'working'; worked: number; breaks: number } | { kind: 'break'; worked: number; breakFor: number } | { kind: 'done'; worked: number; breaks: number }

export function clockedState(c: Clocked): In {
  const end = c.out ?? c.now
  const away = c.out === null && c.breakFrom !== null ? c.now - c.breakFrom : 0
  const worked = Math.max(0, end - c.in - c.breaks - away)
  if (c.out !== null) return { kind: 'done', worked, breaks: c.breaks }
  return c.breakFrom !== null ? { kind: 'break', worked, breakFor: away } : { kind: 'working', worked, breaks: c.breaks }
}

export function fromMark(m: DayMark, clock: string): Clocked {
  const base = mins(m.in)
  const on = (t: string) => base + since(base, mins(t))
  return { in: base, out: m.out ? on(m.out) : null, breakFrom: m.breakIn && !m.breakOut ? on(m.breakIn) : null, breaks: m.breakMins ?? 0, now: on(clock) }
}

export function fromPunches(punches: readonly { direction: 'in' | 'out'; punched_at: string }[], at: number): Clocked | null {
  const ps = punches.map((p) => ({ d: p.direction, t: Math.floor(Date.parse(p.punched_at) / 60000) })).sort((a, b) => a.t - b.t)
  const first = ps.findIndex((p) => p.d === 'in')
  if (first < 0) return null
  let breaks = 0
  let out: number | null = null
  for (const p of ps.slice(first + 1)) {
    if (p.d === 'out') out ??= p.t
    else if (out !== null) {
      breaks += p.t - out
      out = null
    }
  }
  return { in: ps[first]?.t ?? 0, out, breakFrom: null, breaks, now: Math.floor(at / 60000) }
}
