import type { StatusRow } from '@/domain/company/statuses'
import { Card } from '@/shared/ui/Card'
import { Track } from '@/shared/ui/Track'
import { whoName } from '@/domain/people/roster'
import { orderState } from '@/domain/orders/orderState'
import type { EditedOrder } from '@/domain/orders/orders'
import { trackSteps } from './trackSteps'

export function OrderTrack({ o, statuses }: { o: EditedOrder; statuses: readonly StatusRow[] }) {
  const list = trackSteps(o.stt, !!o.done, orderState(o), statuses, o.a, whoName, o.was)
  if (!list.length) return null
  const at = list.findIndex((s) => s.state === 'now' || s.state === 'blocked')
  const step = list[at]
  return (
    <>
      <Card padded className="mb-4 max-[639px]:hidden">
        <Track label="Order progress" steps={list} />
      </Card>
      <Card padded className="mb-4 min-[640px]:hidden">
        <p className="m-0 text-13">
          {step ? (
            <>
              Step {at + 1} of {list.length} · <b>{step.label}</b>
              {step.meta ? ` · ${step.meta}` : ''}
            </>
          ) : (
            <>All {list.length} steps done</>
          )}
        </p>
      </Card>
    </>
  )
}
