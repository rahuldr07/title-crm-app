import type { Leave } from '@/data/types'
import { iso } from '@/shared/lib/format'

export interface OffDay {
  key: string
  day: number
  off: readonly Leave[]
}

export function othersOff(leave: readonly Leave[], personId: string, month: Date, seen: (l: Leave) => boolean = () => true): { days: (OffDay | null)[]; list: Leave[] } {
  const y = month.getFullYear()
  const m = month.getMonth()
  const first = new Date(y, m, 1)
  const last = new Date(y, m + 1, 0)
  const live = leave.filter((l) => l.who !== personId && (l.st === 'approved' || l.st === 'pending') && seen(l))
  const list = live.filter((l) => iso(l.from) <= iso(last) && iso(l.to) >= iso(first)).sort((a, b) => a.from.getTime() - b.from.getTime())
  const lead = (first.getDay() + 6) % 7
  const days: (OffDay | null)[] = Array.from({ length: lead }, () => null)
  for (let d = 1; d <= last.getDate(); d++) {
    const key = iso(new Date(y, m, d))
    days.push({ key, day: d, off: list.filter((l) => iso(l.from) <= key && iso(l.to) >= key) })
  }
  return { days, list }
}

export function monthsBetween(start: Date, end: Date): Date[] {
  const out: Date[] = []
  const stop = new Date(end.getFullYear(), end.getMonth(), 1)
  for (let m = new Date(start.getFullYear(), start.getMonth(), 1); m <= stop && out.length < 3; m = new Date(m.getFullYear(), m.getMonth() + 1, 1)) out.push(m)
  return out
}
