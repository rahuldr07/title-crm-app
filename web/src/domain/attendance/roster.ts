import { availOn, onLeaveOn } from '@/domain/leave/leave'
import { holidayOn, restDay } from '@/domain/attendance/month'
import { midnight, usDate } from '@/shared/lib/format'
import type { ChipKind, Leave, LeaveType, Person, Swap } from '@/data/types'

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

export function leaveToday(requests: readonly Leave[], kinds: readonly LeaveType[], id: string, at: Date): string | null {
  const day = +midnight(at)
  const l = requests.find((r) => r.who === id && r.st === 'approved' && +midnight(r.from) <= day && +midnight(r.to) >= day)
  if (!l) return null
  const kind = kinds.find((t) => t.k === l.type)?.n ?? 'Leave'
  return `On leave today (${kind}${l.by ? `, approved by ${l.by}` : ''})`
}
