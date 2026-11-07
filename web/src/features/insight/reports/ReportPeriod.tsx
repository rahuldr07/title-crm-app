import { RangeBar } from '@/shared/ui/RangeBar'
import { FilterBar } from '@/shared/ui/FilterBar'
import { Banner } from '@/shared/ui/Banner'
import type { RangeState } from '@/shared/lib/range'
import { useOrders } from '@/domain/orders/orders'
import { receivedDays } from '@/domain/orders/received'
import { DayPicker } from './day/DayPicker'
import type { SeedTab } from './reportView'

const FIXED: Partial<Record<SeedTab, string>> = {
  'By staff': 'Live: work in hand right now.',
  'By department': 'Live: work in hand right now.',
  Money: 'By calendar month, every month on file.',
}

export function ReportPeriod({
  tab,
  day,
  onDay,
  range,
  onRange,
}: {
  tab: SeedTab
  day: string
  onDay: (dk: string) => void
  range: RangeState
  onRange: (next: RangeState) => void
}) {
  const orders = useOrders()
  if (tab === 'Received' || tab === 'Assigned') return <DayPicker value={day} days={receivedDays(orders)} onChange={onDay} />
  if (tab === 'Turnaround' || tab === 'Quality')
    return (
      <>
        <RangeBar id="r" value={range} onChange={onRange} />
        <Banner title="Sample history, not the order register: days here will not match Received or the Dashboard." />
      </>
    )
  return <FilterBar label="Period" summary={FIXED[tab]} />
}
