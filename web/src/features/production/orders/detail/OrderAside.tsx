import type { Order } from '@/data/types'
import { feeLabel } from '@/domain/orders/orderFee'
import { deliveryOf, dueMeta, standingOf } from '@/domain/orders/orderState'
import { fmtDT, toIst } from '@/shared/lib/format'
import { Zone } from '@/shared/ui/Zone'

export function OrderFacts({ o, pricing }: { o: Order; pricing: boolean }) {
  const { tone, rel } = dueMeta(o.due, deliveryOf(o), standingOf(o))
  return (
    <>
      <span className={`tf-due--${tone} inline-flex flex-wrap items-center gap-2`}>
        <span className="tf-due__when">
          Due {fmtDT(o.due)} <Zone z="ET" />
        </span>
        <span className="tf-due__when">
          {fmtDT(toIst(o.due))} <Zone z="IST" />
        </span>
        <span className="tf-due__rel">{rel}</span>
      </span>
      {pricing ? <span className="font-mono tabular-nums">{feeLabel(o)}</span> : null}
      {o.age ? <span>{o.age}</span> : null}
    </>
  )
}
