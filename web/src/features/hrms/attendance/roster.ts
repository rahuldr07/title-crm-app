import { availOn, onLeaveOn } from '@/domain/leave/leave'
import { holidayOn, restDay } from '@/domain/attendance/month'
import { usDate } from '@/shared/lib/format'
import type { ChipKind, Person, Swap } from '@/data/types'

interface RosterDay {
  label: string
  chip: ChipKind | null
  swap?: Swap
}

export const UNAVAILABLE: Record<'leave' | 'shift', string> = { leave: 'Unavailable', shift: 'Off shift' }

export function rosterDay(p: Pick<Person, 'id' | 'avail'>, d: Date, swaps: readonly Swap[]): RosterDay {
  if (holidayOn(d)) return { label: 'Holiday', chip: 'n' }
  if (restDay(d)) return { label: 'Rest', chip: null }
  if (onLeaveOn(p.id, d)) return { label: 'Leave', chip: 'r' }
  const flag = availOn(p, d)
  if (flag !== 'ok') return { label: UNAVAILABLE[flag], chip: 'n' }
  const swap = swaps.find((x) => x.st === 'approved' && x.d === usDate(d) && (x.from === p.id || x.to === p.id))
  if (swap) return { label: 'Swap', chip: 'b', swap }
  return { label: 'Working', chip: null }
}

export const weekFrom = (start: Date, offset = 0): Date[] =>
  [...Array(7)].map((_, i) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + offset + i))
