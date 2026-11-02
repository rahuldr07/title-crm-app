import { STAGES } from '@/data/org'
import type { Order } from '@/data/types'
import { useStageName } from '@/domain/company/naming'
import { deliveryOf } from '@/domain/orders/orderState'
import { whoName } from '@/domain/people/roster'
import { Btn } from '@/shared/ui/Button'
import { Due, Status } from '@/shared/ui/Chip'
import { KeyValues } from '@/shared/ui/DetailList'
import { Peek } from '@/shared/ui/Peek'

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
          ['Due', <Due at={order.due} sent={deliveryOf(order)} standing={order.srv?.standing} zone="ET" />],
          ...(order.srv
            ? ([['Stage owners', 'not on the server yet']] as [string, string][])
            : STAGES.map((s): [string, string] => [stageName(s), order.a[s] ? whoName(order.a[s]) : 'Unassigned']))
        ]}
      />
    </Peek>
  ) : null
}
