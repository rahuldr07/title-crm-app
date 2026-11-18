import { ASSIGN_STAGES } from '@/data/org'
import { useProducts } from '@/domain/clients/clientBook'
import type { Order } from '@/data/types'
import { useStageName } from '@/domain/company/naming'
import { deliveryOf, standingOf } from '@/domain/orders/orderState'
import { whoName } from '@/domain/people/roster'
import type { ReactNode } from 'react'
import { Avatar } from '@/shared/ui/Avatar'
import { Btn } from '@/shared/ui/Button'
import { Due, Status } from '@/shared/ui/Chip'
import { KeyValues } from '@/shared/ui/DetailList'
import { Peek } from '@/shared/ui/Peek'
import { Zone } from '@/shared/ui/Zone'
import { fmtDT, toIst } from '@/shared/lib/format'
import { dueNote } from './dueNote'

export function OrderPeek({ order, onClose, onOpen, onAssign }: { order: Order | undefined; onClose: () => void; onOpen: (id: string) => void; onAssign?: ((id: string) => void) | undefined }) {
  const stageName = useStageName()
  const products = useProducts()
  const gaps = order ? ASSIGN_STAGES.filter((s) => !order.a[s]) : []
  const note = order ? dueNote(order, stageName) : undefined
  return order ? (
    <Peek
      open
      onOpenChange={(open) => !open && onClose()}
      eyebrow={`Order ${order.id}`}
      title={order.prop || order.id}
      sub={[[order.co, order.st].filter(Boolean).join(', '), order.cl, order.pr, products.find((p) => p.id === order.pr)?.n].filter(Boolean).join(' · ')}
      actions={
        <>
          {onAssign && !order.srv && ASSIGN_STAGES.some((s) => !order.a[s]) ? (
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
          ...(order.prop ? [] : ([['Address', 'No address on file']] as [string, string][])),
          ['Status', <Status code={order.stt} />],
          ['Due', <span className="grid gap-1"><Due at={order.due} sent={deliveryOf(order)} standing={standingOf(order)} zone="ET" /><span className="text-13 tabular-nums">{fmtDT(toIst(order.due))} <Zone z="IST" /></span>{note ? <span className="text-13">{note}</span> : null}</span>],
          ...(order.srv
            ? order.srv.stages.map((s): [string, ReactNode] => [
                s.name,
                s.assigneeName ? (
                  <span className="inline-flex items-center gap-2">
                    <Avatar small name={s.assigneeName} />
                    {s.assigneeName}
                    {s.workingSince ? ' · working now' : ''}
                  </span>
                ) : (
                  'Unassigned'
                ),
              ])
            : [
                ...ASSIGN_STAGES.filter((s) => order.a[s]).map((s): [string, ReactNode] => [
                  stageName(s),
                  <span className="inline-flex items-center gap-2">
                    <Avatar small name={whoName(order.a[s] ?? '')} />
                    {whoName(order.a[s] ?? '')}
                  </span>,
                ]),
                ...(gaps.length ? ([['Unassigned', gaps.length === ASSIGN_STAGES.length ? 'Every stage' : gaps.map((s) => stageName(s)).join(', ')]] as [string, string][]) : []),
              ]),
        ]}
      />
    </Peek>
  ) : null
}
