import { useMemo, useState } from 'react'
import type { OrderStatus } from '@/data/types'
import { STAGE_STATUS, curStageOf } from '@/domain/assignment/sla'
import { useSession } from '@/domain/auth/SessionProvider'
import { useStageName } from '@/domain/company/naming'
import type { EditedOrder } from '@/domain/orders/orders'
import { viewQuery } from '@/domain/orders/ordersQuery'
import { setOrderField } from '@/domain/orders/orderWrites'
import { statusRefusal } from '@/domain/orders/statusMoves'
import { useGo } from '@/shared/hooks/useGo'
import { Btn } from '@/shared/ui/Button'
import { Card, CardBody, CardHead } from '@/shared/ui/Card'
import { Status } from '@/shared/ui/Chip'
import { Fault } from '@/shared/ui/Fault'
import { List, ListItem } from '@/shared/ui/List'
import { useUi } from '@/shared/ui/UiProvider'
import { useOrdersList } from '@/domain/orders/useOrdersList'

const backTo = (o: EditedOrder): OrderStatus | undefined => o.was ?? STAGE_STATUS[curStageOf(o) ?? '']

export function MyWaiting() {
  const { me } = useSession()
  const { toast } = useUi()
  const navigate = useGo()
  const stageName = useStageName()
  const [fault, setFault] = useState<string | null>(null)
  const mine = useOrdersList(useMemo(() => viewQuery('waiting', { filters: { with: ['me'] }, limit: 100 }), []), { queue: false, grows: false, filtered: false }).rows
  if (!mine.length) return null
  const resume = (o: EditedOrder, to: OrderStatus, from: string) => {
    const refused = setOrderField(me, o.id, 'stt', to, 'It is in')
    setFault(refused)
    if (!refused) toast({ title: `Resumed ${from}`, rec: o.id })
  }
  return (
    <Card>
      <CardHead title="Waiting on someone" actions={<span className="text-13 text-ink2">clock stopped</span>} />
      {fault ? (
        <CardBody>
          <Fault text={fault} />
        </CardBody>
      ) : null}
      <List bare>
        {mine.map((o) => {
          const from = stageName(curStageOf(o) ?? '')
          const to = backTo(o)
          const mayResume = !o.srv && !!to && statusRefusal(me, o.id, to) === null
          return (
            <ListItem
              key={o.id}
              wrap
              title={o.prop || o.id}
              detail={
                <>
                  {o.prop ? o.id : 'No address on file'} · <Status code={o.stt} /> · from {from}
                </>
              }
              right={
                mayResume && to ? (
                  <Btn variant="outline" size="sm" onClick={() => resume(o, to, from)}>
                    It is in: resume {from}
                  </Btn>
                ) : (
                  <Btn variant="outline" size="sm" aria-label={`Open ${o.id}`} onClick={() => navigate({ to: '/orders/$orderId', params: { orderId: o.id } })}>
                    Open
                  </Btn>
                )
              }
            />
          )
        })}
      </List>
    </Card>
  )
}
