import { RangeBar } from '@/shared/ui/RangeBar'
import { FilterBar } from '@/shared/ui/FilterBar'
import type { RangeState } from '@/shared/lib/range'
import { useOrders } from '@/domain/orders/orders'
import { receivedDays } from '@/domain/orders/received'
import { DayPicker } from './day/DayPicker'
import type { ReportTab } from './reportView'
import { Seg } from '@/shared/ui/Tabs'
import { REPORT_DAYS, type ReportDays } from '@/domain/reports/reportWindow'

const FIXED: Partial<Record<ReportTab, string>> = {
  Work: 'Live: work in hand right now.',
  Money: 'By calendar month, every month on file.',
}

export function ReportPeriod({
  tab,
  day,
  onDay,
  range,
  onRange,
}: {
  tab: ReportTab
  day: string
  onDay: (dk: string) => void
  range: RangeState
  onRange: (next: RangeState) => void
}) {
  const orders = useOrders()
  if (tab === 'Day') return <DayPicker value={day} days={receivedDays(orders)} onChange={onDay} />
  if (tab === 'Turnaround' || tab === 'Quality')
    return (
      <RangeBar id="r" value={range} onChange={onRange} note="sample history, not the order register" />
    )
  return <FilterBar label="Period" summary={FIXED[tab]} />
}

export function ServerPeriod({ days, onDays }: { days: ReportDays | null; onDays: (next: ReportDays) => void }) {
  if (!days) return <FilterBar label="Period" summary="Orders open now. The date range does not apply." />
  return <FilterBar label="Date range" facets={<Seg label="Date range" options={REPORT_DAYS} value={days} onChange={onDays} />} />
}
