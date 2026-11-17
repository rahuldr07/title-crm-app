import type { Order } from '@/data/types'
import { useSession } from '@/domain/auth/SessionProvider'
import { statusColour, statusName, useStatuses } from '@/domain/company/statuses'
import { orderAsEdited, orderById } from '@/domain/orders/orders'
import { deliveryOf, dueMeta, isOpen, standingOf } from '@/domain/orders/orderState'
import { now } from '@/shared/lib/clock'
import { fmtTime } from '@/shared/lib/format'
import { Zone } from '@/shared/ui/Zone'
import { ProductCode } from './ProductCode'
import { Kanban } from '@/shared/ui/Kanban'
import { LinkButton } from '@/shared/ui/Button'
import { boardColumns, boardMove, boardRefusal, cardDay } from './orderBoard'

function CardDue({ o }: { o: Order }) {
  const { tone, rel } = dueMeta(o.due, deliveryOf(o), standingOf(o))
  return (
    <span className={`tf-due tf-due--${tone}`}>
      <span className="flex flex-wrap items-center gap-x-1 font-mono tabular-nums">
        <span>{cardDay(o.due, now())}</span>
        <span>{fmtTime(o.due)}</span>
        <Zone z="ET" />
      </span>
      <span className="tf-due__rel">{rel}</span>
    </span>
  )
}

export function OrdersBoard({ orders, onOpen }: { orders: readonly Order[]; onOpen: (id: string) => void }) {
  const { me } = useSession()
  const statuses = useStatuses()
  const open = orders.filter(isOpen)
  const columns = boardColumns(statuses, open.map((o) => o.stt))
  return (
    <Kanban
      fill
      label="Orders by stage, scrolls sideways"
      columns={columns.map(([key, [name]]) => ({ key, label: name, colour: statusColour(key, statuses), empty: `No open orders are on ${name}.` }))}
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
            {o.cl} · <ProductCode code={o.pr} />
          </span>
          <CardDue o={o} />
        </>
      )}
    />
  )
}
