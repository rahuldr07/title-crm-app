import type { Order } from '@/data/types'
import { orderAsEdited } from '@/domain/orders/orders'
import { seedReturned, sentBackNote } from '@/domain/orders/returned'
import { useOrderDetail } from '@/domain/orders/useOrdersServer'
import { ReturnedLine } from '@/shared/ui/ReturnedLine'

export function ReturnedNote({ order }: { order: Order }) {
  const back = order.srv?.sentBack ? order.srv.uuid : undefined
  const { history, failed } = useOrderDetail(back, false)
  const said = order.srv ? (history ? sentBackNote(history.map(([, what, by, detail]) => ({ what, by, detail }))) : null) : seedReturned(orderAsEdited(order))
  if (said) return <ReturnedLine {...said} />
  return back ? <ReturnedLine by="QC" text={failed ? 'the note could not be read; open the order to see it.' : ''} /> : null
}
