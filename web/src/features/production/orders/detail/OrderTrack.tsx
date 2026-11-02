import type { StatusRow } from '@/domain/company/statuses'
import { Card } from '@/shared/ui/Card'
import { Track } from '@/shared/ui/Track'
import { whoName } from '@/domain/people/roster'
import { orderState } from '@/domain/orders/orderState'
import type { Order } from '@/data/types'
import { trackSteps } from './trackSteps'

export function OrderTrack({ o, statuses }: { o: Order; statuses: readonly StatusRow[] }) {
  const list = trackSteps(o.stt, !!o.done, orderState(o), statuses, o.a, whoName)
  if (!list.length) return null
  return (
    <Card padded className="mb-4">
      <Track label="Order progress" steps={list} />
    </Card>
  )
}
