import type { StatusRow } from '@/domain/company/statuses'
import { Card } from '@/shared/ui/Card'
import { Track } from '@/shared/ui/Track'
import { whoName } from '@/domain/people/roster'
import { orderState } from '@/domain/orders/orderState'
import type { EditedOrder } from '@/domain/orders/orders'
import { OrderFacts } from './OrderAside'
import { trackSteps } from './trackSteps'

const stepsOf = (o: EditedOrder, statuses: readonly StatusRow[]) => trackSteps(o.stt, !!o.done, orderState(o), statuses, o.a, whoName, o.was)

export function OrderSummary({ o, statuses, pricing }: { o: EditedOrder; statuses: readonly StatusRow[]; pricing: boolean }) {
  const list = stepsOf(o, statuses)
  return (
    <Card padded className="mb-4">
      <OrderFacts o={o} pricing={pricing} />
      {list.length ? (
        <div className="mt-4 border-t border-border pt-3 max-[639px]:hidden">
          <Track label="Order progress" steps={list} />
        </div>
      ) : null}
    </Card>
  )
}

export function StepLine({ o, statuses }: { o: EditedOrder; statuses: readonly StatusRow[] }) {
  const list = stepsOf(o, statuses)
  if (!list.length) return null
  const at = list.findIndex((s) => s.state === 'now' || s.state === 'blocked')
  const step = list[at]
  return (
    <p className="m-0 mb-2 text-13 min-[640px]:hidden">
      {step ? (
        <>
          Step {at + 1} of {list.length} · <b>{step.label}</b>
          {step.meta ? ` · ${step.meta}` : ''}
        </>
      ) : (
        <>All {list.length} steps done</>
      )}
    </p>
  )
}
