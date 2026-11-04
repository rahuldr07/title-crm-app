import type { Order } from '@/data/types'
import { useSession } from '@/domain/auth/SessionProvider'
import { statusName, useStatuses } from '@/domain/company/statuses'
import { orderAsEdited, orderById } from '@/domain/orders/orders'
import { deliveryOf } from '@/domain/orders/orderState'
import { Kanban } from '@/shared/ui/Kanban'
import { LinkButton } from '@/shared/ui/Button'
import { Due } from '@/shared/ui/Chip'
import { boardColumns, boardMove, boardRefusal } from './orderBoard'

export function OrdersBoard({ orders, onOpen }: { orders: readonly Order[]; onOpen: (id: string) => void }) {
  const { me } = useSession()
  const statuses = useStatuses()
  const open = orders.filter((o) => !o.done)
  const columns = boardColumns(statuses, open.map((o) => o.stt))
  return (
    <Kanban
      fill
      label="Orders by stage, scrolls sideways"
      columns={columns.map(([key, [name]]) => ({ key, label: name, empty: `No open orders are on ${name}.` }))}
      items={open}
      idOf={(o) => o.id}
      columnOf={(o) => o.stt}
      nameOf={(o) => `Order ${o.id}`}
      canMove={(o, to) => {
        const base = orderById(o.id)
        return base ? boardRefusal(me, orderAsEdited(base), to) : 'That order is not here.'
      }}
      onMove={(o, to) => boardMove(me, o.id, to)}
      moved={(o, to) => ({ title: `Moved to ${statusName(to, statuses)}`, rec: o.id })}
      renderCard={(o) => (
        <>
          <LinkButton className="justify-start font-mono font-bold tabular-nums" label={`Open order ${o.id}`} onClick={() => onOpen(o.id)}>
            {o.id}
          </LinkButton>
          <span className="text-13">{o.prop || 'No address on file'}</span>
          <span className="text-13">
            {o.cl} · {o.pr}
          </span>
          <Due at={o.due} sent={deliveryOf(o)} standing={o.srv?.standing} zone="ET" />
        </>
      )}
    />
  )
}
