import { onLeaveOn } from '@/domain/leave/leave'
import { whoName } from '@/domain/people/roster'
import { parseUsDate } from '@/shared/lib/format'
import type { Swap } from '@/data/types'

export function swapClash(x: Pick<Swap, 'from' | 'to' | 'd'>): string | null {
  const day = parseUsDate(x.d)
  if (Number.isNaN(day.getTime())) return null
  if (onLeaveOn(x.from, day)) return `${whoName(x.from)} is on approved leave that day, so there is no shift to hand over.`
  if (onLeaveOn(x.to, day)) return `${whoName(x.to)} is on approved leave that day, so cannot take the shift.`
  return null
}
