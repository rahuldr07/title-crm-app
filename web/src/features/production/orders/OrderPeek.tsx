import { STAGES } from '@/data/org'
import type { Order } from '@/data/types'
import { useStageName } from '@/domain/company/naming'
import { deliveryOf } from '@/domain/orders/orderState'
import { whoName } from '@/domain/people/roster'
import type { ReactNode } from 'react'
import { Owners } from '@/shared/ui/Avatar'
import { Btn } from '@/shared/ui/Button'
import { Due, Status } from '@/shared/ui/Chip'
import { KeyValues } from '@/shared/ui/DetailList'
import { Peek } from '@/shared/ui/Peek'
import { Zone } from '@/shared/ui/Zone'
import { fmtDT, toIst } from '@/shared/lib/format'

export function OrderPeek({ order, onClose, onOpen }: { order: Order | undefined; onClose: () => void; onOpen: (id: string) => void }) {
  const stageName = useStageName()
  return order ? (
    <Peek
      open
      onOpenChange={(open) => !open && onClose()}
      eyebrow={`Order ${order.id}`}
      title={order.prop || order.id}
      sub={`${order.cl} · ${order.pr}`}
      actions={<Btn onClick={() => onOpen(order.id)}>Open the order</Btn>}
    >
      <KeyValues
        rows={[
          ['Address', [order.prop || 'No address on file', [order.co, order.st].filter(Boolean).join(', ')].join(' · ')],
          ['Status', <Status code={order.stt} />],
          ['Due', <span className="grid gap-1"><Due at={order.due} sent={deliveryOf(order)} standing={order.srv?.standing} zone="ET" /><span className="text-small">{fmtDT(toIst(order.due))} <Zone z="IST" /></span></span>],
          ...(order.srv
            ? ([['Stage owners', 'not on the server yet']] as [string, string][])
            : ([
                [
                  'Stage owners',
                  <Owners
                    stages={STAGES.map((s) => ({
                      name: order.a[s] ? whoName(order.a[s]) : null,
                      title: order.a[s] ? `${stageName(s)}: ${whoName(order.a[s])}` : `${stageName(s)}: unassigned`,
                    }))}
                  />,
                ],
              ] as [string, ReactNode][])),
          ...(order.srv ? [] : STAGES.map((s): [string, string] => [stageName(s), order.a[s] ? whoName(order.a[s]) : 'Unassigned']))
        ]}
      />
    </Peek>
  ) : null
}
