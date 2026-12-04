import { useState } from 'react'
import { useWaiting } from '@/domain/assignment/useAssignmentServer'
import { etWall } from '@/domain/orders/orders.map'
import { fmtDT, TZ } from '@/shared/lib/format'
import { Empty } from '@/shared/ui/Banner'
import { Btn } from '@/shared/ui/Button'
import { Card, CardBody, CardHead } from '@/shared/ui/Card'
import { Checkbox } from '@/shared/ui/Controls'
import { DataTable } from '@/shared/ui/DataTable'
import { Fault } from '@/shared/ui/Fault'
import { Field } from '@/shared/ui/Form'
import { Note } from '@/shared/ui/Layout'
import { SkeletonLines } from '@/shared/ui/Skeleton'
import { TierChip } from '@/shared/ui/Chip'
import { useGiveOutModal } from '@/shared/editors/GiveOut'

export function ServerGiveOut() {
  const waiting = useWaiting()
  const open = useGiveOutModal()
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set())
  if (waiting.isPending) return <SkeletonLines lines={6} />
  if (waiting.isError) return <Fault text={waiting.error.message} />
  const { orders, total } = waiting.data
  if (!orders.length)
    return (
      <Card>
        <Empty good title="Nothing is waiting to be given out">
          Orders made from mail wait here until a lead gives them out.
        </Empty>
      </Card>
    )
  const live = orders.filter((o) => picked.has(o.order_id)).map((o) => o.order_id)
  const all = live.length === orders.length
  const pick = (id: string) =>
    setPicked((was) => {
      const next = new Set(was)
      if (!next.delete(id)) next.add(id)
      return next
    })
  const ids = live.length ? live : orders.map((o) => o.order_id)
  return (
    <Card>
      <CardHead
        title={`Waiting to be given out · ${total}`}
        actions={<Btn onClick={() => open(ids)}>{live.length ? `Give out ${live.length} picked` : `Give out all ${orders.length}`}</Btn>}
      />
      <CardBody style={{ paddingBottom: 0 }}>
        <Note bottom={8}>
          Pick the orders to give out, or give out all {orders.length} shown. Rush goes first, then earliest due.
          {total > orders.length ? ` Showing the first ${orders.length} of ${total}. Give these out to see the next ones.` : ''}
        </Note>
        <Field layout="wrap" className="inline-flex items-center gap-2 text-13" label={`Select all ${orders.length}`}>
          <Checkbox field checked={all} onChange={() => setPicked(all ? new Set() : new Set(orders.map((o) => o.order_id)))} />
        </Field>
      </CardBody>
      <DataTable
        frame={false}
        noun="orders"
        mobile="cards"
        min={760}
        emptyText="Nothing is waiting to be given out."
        cols={[{ l: 'Pick', w: 56, f: 0, sort: false }, { l: 'Order', w: 130, f: 0 }, { l: 'Client' }, { l: 'Product' }, { l: 'Tier', w: 100, f: 0 }, { l: 'Received' }, { l: 'Due' }]}
        rows={orders.map((o) => ({
          id: o.order_id,
          label: o.number,
          c: [
            { raw: <Checkbox label={`Pick ${o.number}`} checked={picked.has(o.order_id)} onChange={() => pick(o.order_id)} /> },
            { v: o.number, id: true, s: o.address },
            { v: o.client_name },
            { v: o.product_name },
            { raw: <TierChip tier={o.tier} />, sort: ['rush', 'priority', 'standard'].indexOf(o.tier) },
            { v: `${fmtDT(etWall(o.received_at))} ${TZ}`, sort: o.received_at },
            { v: `${fmtDT(etWall(o.due_at))} ${TZ}`, sort: o.due_at },
          ],
        }))}
      />
    </Card>
  )
}
