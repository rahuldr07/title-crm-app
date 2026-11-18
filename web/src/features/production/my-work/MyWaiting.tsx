import { useState } from 'react'
import type { OrderStatus } from '@/data/types'
import { STAGE_STATUS, curStageOf, isHeld } from '@/domain/assignment/sla'
import { useSession } from '@/domain/auth/SessionProvider'
import { useStageName } from '@/domain/company/naming'
import { useOrders, type EditedOrder } from '@/domain/orders/orders'
import { ownerOf } from '@/domain/orders/ordersFilter'
import { isOpen } from '@/domain/orders/orderState'
import { setOrderField } from '@/domain/orders/orderWrites'
import { statusRefusal } from '@/domain/orders/statusMoves'
import { useGo } from '@/shared/hooks/useGo'
import { Btn } from '@/shared/ui/Button'
import { Status } from '@/shared/ui/Chip'
import { DataTable, type DataRow } from '@/shared/ui/DataTable'
import { Fault } from '@/shared/ui/Fault'
import { SectionHead } from '@/shared/ui/PageHead'
import { useUi } from '@/shared/ui/UiProvider'

const backTo = (o: EditedOrder): OrderStatus | undefined => o.was ?? STAGE_STATUS[curStageOf(o) ?? '']

export function MyWaiting() {
  const { me } = useSession()
  const { toast } = useUi()
  const navigate = useGo()
  const stageName = useStageName()
  const [fault, setFault] = useState<string | null>(null)
  const mine = useOrders().filter((o) => isOpen(o) && isHeld(o.stt) && ownerOf(o) === me.id)
  if (!mine.length) return null
  const resume = (o: EditedOrder, to: OrderStatus, from: string) => {
    const refused = setOrderField(me, o.id, 'stt', to, 'It is in')
    setFault(refused)
    if (!refused) toast({ title: `Resumed ${from}`, rec: o.id })
  }
  const rows: DataRow[] = mine.map((o) => {
    const from = stageName(curStageOf(o) ?? '')
    const to = backTo(o)
    const mayResume = !o.srv && !!to && statusRefusal(me, o.id, to) === null
    const openIt = () => navigate({ to: '/orders/$orderId', params: { orderId: o.id } })
    return {
      id: o.id,
      tone: 'waiting',
      onClick: openIt,
      label: `Open order ${o.id}`,
      c: [
        { v: o.id, id: true, s: o.prop || 'No address on file' },
        { raw: <Status code={o.stt} />, s: `from ${from}` },
        {
          raw:
            mayResume && to ? (
              <Btn variant="outline" size="sm" className="max-[821px]:min-h-11" onClick={() => resume(o, to, from)}>
                It is in: resume {from}
              </Btn>
            ) : (
              <Btn variant="outline" size="sm" className="max-[821px]:min-h-11" onClick={openIt}>
                Open
              </Btn>
            ),
        },
      ],
    }
  })
  return (
    <section>
      <SectionHead>My waiting orders: {mine.length}</SectionHead>
      <Fault text={fault} />
      <DataTable
        noun="waiting orders"
        mobile="cards"
        density="compact"
        paged={rows.length > 25}
        features={{ menu: false }}
        min={640}
        cols={[
          { l: 'Order', w: 150, card: 'primary' },
          { l: 'Waiting', w: 180, card: 'secondary' },
          { l: 'Resume', w: 220, pin: 'end', sort: false },
        ]}
        rows={rows}
        emptyText="Nothing of yours is waiting."
      />
    </section>
  )
}
