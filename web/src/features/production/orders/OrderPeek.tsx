import { STAGES } from '@/data/org'
import type { Order } from '@/data/types'
import { useStageName } from '@/domain/company/naming'
import { deliveryOf } from '@/domain/orders/orderState'
import { whoName } from '@/domain/people/roster'
import type { ReactNode } from 'react'
import { Avatar } from '@/shared/ui/Avatar'
import { Btn } from '@/shared/ui/Button'
import { Due, Status } from '@/shared/ui/Chip'
import { KeyValues } from '@/shared/ui/DetailList'
import { Peek } from '@/shared/ui/Peek'
import { Zone } from '@/shared/ui/Zone'
import { fmtDT, toIst } from '@/shared/lib/format'

export function OrderPeek({ order, onClose, onOpen, onAssign }: { order: Order | undefined; onClose: () => void; onOpen: (id: string) => void; onAssign?: ((id: string) => void) | undefined }) {
  const stageName = useStageName()
  return order ? (
    <Peek
      open
      onOpenChange={(open) => !open && onClose()}
      eyebrow={`Order ${order.id}`}
      title={order.prop || order.id}
      sub={`${order.cl} · ${order.pr}`}
      actions={
        <>
          {onAssign && !order.srv && STAGES.some((s) => !order.a[s]) ? (
            <Btn variant="outline" onClick={() => onAssign(order.id)}>
              Assign stages
            </Btn>
          ) : null}
          <Btn onClick={() => onOpen(order.id)}>Open the order</Btn>
        </>
      }
    >
      <KeyValues
        rows={[
          ['Address', [order.prop || 'No address on file', [order.co, order.st].filter(Boolean).join(', ')].join(' · ')],
          ['Status', <Status code={order.stt} />],
          ['Due', <span className="grid gap-1"><Due at={order.due} sent={deliveryOf(order)} standing={order.srv?.standing} zone="ET" /><span className="text-13">{fmtDT(toIst(order.due))} <Zone z="IST" /></span></span>],
          ...(order.srv
            ? ([['Stage owners', 'not on the server yet']] as [string, string][])
            : STAGES.map((s): [string, ReactNode] => [
                stageName(s),
                <span className="inline-flex items-center gap-2">
                  <Avatar small name={order.a[s] ? whoName(order.a[s]) : null} />
                  {order.a[s] ? whoName(order.a[s]) : 'Nobody yet'}
                </span>,
              ])),
        ]}
      />
    </Peek>
  ) : null
}
