import type { ReactNode } from 'react'
import type { Order } from '@/data/types'
import { useProducts } from '@/domain/clients/clientBook'
import { feeLabel } from '@/domain/orders/orderFee'
import { deliveryOf, dueMeta, standingOf } from '@/domain/orders/orderState'
import { fmtDT, toIst } from '@/shared/lib/format'
import { Zone } from '@/shared/ui/Zone'

export function OrderFacts({ o, pricing }: { o: Order; pricing: boolean }) {
  const { tone, rel } = dueMeta(o.due, deliveryOf(o), standingOf(o))
  const product = useProducts().find((p) => p.id === o.pr)
  const facts: [string, ReactNode][] = [
    [
      'Due',
      <span className={`tf-due tf-due--${tone}`}>
        <span className="tf-due__rel text-sm">{rel}</span>
        <span className="tf-due__when font-normal">
          {fmtDT(o.due)} <Zone z="ET" />
        </span>
        <span className="tf-due__when font-normal">
          {fmtDT(toIst(o.due))} <Zone z="IST" />
        </span>
      </span>,
    ],
    ['Client', o.cl],
    ['Product', product ? `${o.pr} — ${product.n}` : o.pr],
    ...(pricing ? ([['Fee', <span className="font-mono tabular-nums">{feeLabel(o)}</span>]] as [string, ReactNode][]) : []),
    ...(o.age ? ([['Time in stage', o.age]] as [string, ReactNode][]) : []),
  ]
  return (
    <dl className="m-0 flex flex-wrap gap-6">
      {facts.map(([label, value]) => (
        <div key={label} className="grid content-start gap-1">
          <dt className="text-13">{label}</dt>
          <dd className="m-0 font-semibold">{value}</dd>
        </div>
      ))}
    </dl>
  )
}
