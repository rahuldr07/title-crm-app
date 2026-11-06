import { RangeBar } from '@/shared/ui/RangeBar'
import { FilterBar } from '@/shared/ui/FilterBar'
import { Banner } from '@/shared/ui/Banner'
import type { RangeState } from '@/shared/lib/range'
import { useOrders } from '@/domain/orders/orders'
import { receivedDays } from '@/domain/orders/received'
import { DayPicker } from './day/DayPicker'
import type { SeedTab } from './reportView'

const FIXED: Partial<Record<SeedTab, string>> = {
  'By staff': 'Today, live. This report counts the work in hand right now, so there is no period to choose.',
  'By department': 'Today, live. This report counts the work in hand right now, so there is no period to choose.',
  Money: 'Every month on file. Billing closes by calendar month, so the months are the period.',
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
        <Banner title="Sample history — not from the order register">
          {tab === 'Quality'
            ? 'Quality reads the design’s 90-day sample of deliveries and ratings, with what is sent or rated here added on.'
            : 'Turnaround reads the design’s 90-day sample of deliveries, with what is sent here added on.'}{' '}
          The sample shares no order with the register, so a day here will not match Received or the Dashboard.
        </Banner>
      </>
    )
  return <FilterBar label="Period" summary={FIXED[tab]} />
}
