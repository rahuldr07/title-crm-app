import type { ReactNode } from 'react'
import type { Order } from '@/data/types'
import { feeLabel } from '@/domain/orders/orderFee'
import { deliveryOf, standingOf } from '@/domain/orders/orderState'
import { fmtDT, toIst } from '@/shared/lib/format'
import { Card, Label } from '@/shared/ui/Card'
import { Due } from '@/shared/ui/Chip'
import { KeyValues } from '@/shared/ui/DetailList'
import { Zone } from '@/shared/ui/Zone'

function Glance({ o, pricing }: { o: Order; pricing: boolean }) {
  const facts: [string, ReactNode][] = [
    ...(pricing ? ([['Fee', <span className="font-mono tabular-nums">{feeLabel(o)}</span>]] as [string, ReactNode][]) : []),
    ...(o.age ? ([['In stage', o.age]] as [string, string][]) : []),
  ]
  return (
    <>
      <Label>Due</Label>
      <Due at={o.due} sent={deliveryOf(o)} standing={standingOf(o)} zone="ET" />
      <p className="m-0 mt-2 text-13">
        {fmtDT(toIst(o.due))} <Zone z="IST" />
      </p>
      {facts.length ? (
        <div className="mt-3">
          <KeyValues rows={facts} />
        </div>
      ) : null}
    </>
  )
}

export function OrderGlance({ o, pricing, step, actions }: { o: Order; pricing: boolean; step: ReactNode; actions: ReactNode }) {
  return (
    <Card padded className="mb-4 min-[1080px]:hidden">
      {step}
      <Glance o={o} pricing={pricing} />
      {actions ? <div className="mt-3 flex flex-wrap gap-2">{actions}</div> : null}
    </Card>
  )
}

export function OrderAside({ o, pricing }: { o: Order; pricing: boolean }) {
  return (
    <aside className="max-[1079px]:hidden min-[1080px]:sticky min-[1080px]:top-20 self-start">
      <Card padded>
        <Glance o={o} pricing={pricing} />
      </Card>
    </aside>
  )
}
