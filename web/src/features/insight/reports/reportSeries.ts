import type { Delivery } from '@/data/deliveries'
import { lateByDay, type LateDay } from '@/domain/orders/metrics'
import type { WireReport } from '@/domain/reports/reports.api'
import { parseIso } from '@/shared/lib/format'
import { inRange, spanDays, type Span } from '@/shared/lib/range'

export const windowColumns = (deliveries: readonly Delivery[], window: Span): LateDay[] =>
  lateByDay(
    deliveries.filter((d) => inRange(d.d, window)),
    window.to,
    spanDays(window),
  )

export function serverColumns(report: Pick<WireReport, 'columns' | 'rows' | 'since' | 'until'>): LateDay[] {
  const at = (key: string) => report.columns.findIndex((c) => c.key === key)
  const [day, delivered, late] = [at('day'), at('delivered'), at('late')]
  const days = lateByDay([], parseIso(report.until), spanDays({ from: parseIso(report.since), to: parseIso(report.until) }))
  if (day < 0 || delivered < 0 || late < 0) return days
  const slots = new Map(days.map((d) => [d.day.getTime(), d]))
  for (const row of report.rows) {
    const slot = slots.get(parseIso(String(row[day])).getTime())
    if (!slot) continue
    slot.total = Number(row[delivered] ?? 0)
    slot.late = Number(row[late] ?? 0)
  }
  return days
}
