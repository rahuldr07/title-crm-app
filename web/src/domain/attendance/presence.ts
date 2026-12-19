import type { DayMark, Person } from '@/data/types'
import { availOn, staffDay } from '@/domain/leave/leave'
import { pad, toIst } from '@/shared/lib/format'
import { elapsed, inWindow, ist, mins, shiftOf } from './workingDay'
import type { UiVariant } from '@/shared/lib/appearance'

export type Presence = 'in' | 'break' | 'done' | 'due' | 'missing' | 'leave' | 'off'

export const PRESENCE: Record<Presence, string> = {
  in: 'Checked in now',
  break: 'On a break',
  done: 'Checked out',
  due: 'Available',
  missing: 'Not checked in',
  leave: 'On leave',
  off: 'Off shift',
}

export const PRESENCE_TERMS =
  'The team: everyone in a department, you included. Available: expected at work today, not on leave or off shift. Checked in now: has checked in and not yet out. On leave and Off shift: away today. Team’s Team members is the same team without you.'

export const presenceTerms = (ui: UiVariant): string => (ui === 'main' ? PRESENCE_TERMS.replace('Team’s Team members', 'Team’s Everyone else') : PRESENCE_TERMS)

type Member = Pick<Person, 'id' | 'avail' | 'shift' | 'dep' | 'active'>

export const teamOf = <T extends Pick<Person, 'dep' | 'active'>>(people: readonly T[]): T[] => people.filter((p) => p.active !== false && p.dep.length > 0)

const clockOf = (at: Date): number => {
  const t = toIst(at)
  return t.getHours() * 60 + t.getMinutes()
}

const onShift = (p: Pick<Person, 'shift'>, at: Date): boolean => {
  const sh = shiftOf(p)
  return inWindow(mins(sh.from), elapsed(sh.from, sh.to) || 1440, clockOf(at))
}

export function presenceOf(p: Member, at: Date, mark: DayMark | null | undefined): Presence {
  const avail = availOn(p, staffDay(at))
  if (avail === 'leave') return 'leave'
  if (avail === 'shift') return 'off'
  if (mark?.in) return mark.out ? 'done' : mark.breakIn && !mark.breakOut ? 'break' : 'in'
  return onShift(p, at) ? 'missing' : 'due'
}

export const isAvailable = (s: Presence): boolean => s !== 'leave' && s !== 'off'

export const isCheckedIn = (s: Presence): boolean => s === 'in' || s === 'break'

export interface Headcount {
  team: number
  available: number
  checkedIn: number
  leave: number
  off: number
}

export function headcount(people: readonly Member[], at: Date, markOf: (id: string) => DayMark | null | undefined): Headcount {
  const states = teamOf(people).map((p) => presenceOf(p, at, markOf(p.id)))
  return {
    team: states.length,
    available: states.filter(isAvailable).length,
    checkedIn: states.filter(isCheckedIn).length,
    leave: states.filter((s) => s === 'leave').length,
    off: states.filter((s) => s === 'off').length,
  }
}

export function dayStarts(people: readonly Member[], at: Date): string | null {
  const team = teamOf(people)
  if (team.some((p) => onShift(p, at))) return null
  const now = clockOf(at)
  const starts = [...new Set(team.map((p) => shiftOf(p).from))].sort((a, b) => (mins(a) - now + 1440) % 1440 - ((mins(b) - now + 1440) % 1440))
  const [first] = starts
  if (!first) return null
  const wait = (mins(first) - now + 1440) % 1440
  return `The India day has not started. The first shift starts at ${ist(first)}, in ${Math.floor(wait / 60)}h ${pad(wait % 60)}m.`
}

export const startsAt = (p: Pick<Person, 'shift'>): string => `Starts ${ist(shiftOf(p).from)}`
