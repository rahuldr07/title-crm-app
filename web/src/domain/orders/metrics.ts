import { ONTIMETARGET } from '@/data/budget'
import type { Delivery } from '@/data/deliveries'
import { now } from '@/shared/lib/clock'
import { iso } from '@/shared/lib/format'

export { ONTIMETARGET }
export type { Delivery }

export interface OnTime {
  pct: number | null
  total: number
  late: number
  rows: Delivery[]
}

export function onTime30(deliveries: Delivery[]): OnTime {
  const cut = now().getTime() - 30 * 86400000
  const rows = deliveries.filter((d) => d.d.getTime() >= cut)
  if (!rows.length) return { pct: null, total: 0, late: 0, rows: [] }
  const late = rows.filter((d) => d.late)
  return {
    pct: ((rows.length - late.length) / rows.length) * 100,
    total: rows.length,
    late: late.length,
    rows: late,
  }
}

export interface LateDay {
  day: Date
  total: number
  late: number
}

export function lateByDay(deliveries: readonly Delivery[], to: Date, days: number): LateDay[] {
  const out: LateDay[] = Array.from({ length: days }, (_, i) => ({
    day: new Date(to.getFullYear(), to.getMonth(), to.getDate() - (days - 1 - i)),
    total: 0,
    late: 0,
  }))
  const at = new Map(out.map((d) => [iso(d.day), d]))
  for (const d of deliveries) {
    const slot = at.get(iso(d.d))
    if (!slot) continue
    slot.total += 1
    if (d.late) slot.late += 1
  }
  return out
}
