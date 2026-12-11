import { ASSIGN_STAGES } from '@/data/org'
import { useProducts } from '@/domain/clients/clientBook'
import type { Order } from '@/data/types'
import { useStageName } from '@/domain/company/naming'
import { statusName, useStatuses } from '@/domain/company/statuses'
import { deliveryOf, standingOf } from '@/domain/orders/orderState'
import { whoName } from '@/domain/people/roster'
import type { ReactNode } from 'react'
import { Avatar } from '@/shared/ui/Avatar'
import { Btn } from '@/shared/ui/Button'
import { Chip, Due, Status } from '@/shared/ui/Chip'
import { CopyButton } from '@/shared/ui/CopyButton'
import { KeyValues } from '@/shared/ui/DetailList'
import { Peek } from '@/shared/ui/Peek'
import { now } from '@/shared/lib/clock'
import { istStamp } from '@/shared/lib/ist'
import { dueNote } from '@/features/production/orders/dueNote'
import { stageLine } from './orderRows'

export interface WaitingFacts {
  reason?: string | null | undefined
  followUp?: ReactNode
}

export function OrderPeek({ order, onClose, onOpen, onAssign, waiting, part }: { order: Order | undefined; onClose: () => void; onOpen: (id: string) => void; onAssign?: ((id: string) => void) | undefined; waiting?: WaitingFacts | undefined; part?: { mine: boolean; line: string } | undefined }) {
  const stageName = useStageName()
  const statuses = useStatuses()
  const paused = !!order && standingOf(order) === 'paused'
  const held = paused ? order.srv : undefined
  const facts: [string, ReactNode][] = paused
    ? [
        ...(waiting?.reason ? [['Waiting for', waiting.reason] as [string, ReactNode]] : []),
        ...(held?.pausedIso ? [['Waiting since', <span className="tabular-nums">{istStamp(held.pausedIso)}</span>] as [string, ReactNode]] : []),
        ...(waiting?.followUp ? [['Follow up', waiting.followUp] as [string, ReactNode]] : []),
        ...(held?.resume ? [['Comes back to', statusName(held.resume, statuses)] as [string, ReactNode]] : []),
      ]
    : []
  const products = useProducts()
  const gaps = order ? ASSIGN_STAGES.filter((s) => !order.a[s]) : []
  const note = order ? dueNote(order, stageName) : undefined
  const stage = order ? stageLine(order, now(), stageName) : ''
  return order ? (
    <Peek
      open
      onOpenChange={(open) => !open && onClose()}
      eyebrow={
        <span className="inline-flex items-center gap-1">
          Order {order.id}
          <CopyButton value={order.id} what="order number" />
        </span>
      }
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
      {part ? (
        <div className="mb-3 grid justify-items-start gap-2">
          <Chip kind={part.mine ? 'b' : 'n'} plain>
            {part.mine ? 'At my stage' : 'View only'}
          </Chip>
          {part.mine ? null : <p className="m-0 text-13">You can read this order.{part.line ? ` ${part.line}.` : ''}</p>}
        </div>
      ) : null}
      <KeyValues
        rows={[
          ...(order.prop ? [] : ([['Address', 'No address on file']] as [string, string][])),
          ['Status', <span className="grid justify-items-start gap-1"><Status code={order.stt} />{stage ? <span className="text-13">{stage}</span> : null}</span>],
          ['Due', <span className="grid gap-1"><Due at={order.due} sent={deliveryOf(order)} standing={standingOf(order)} zone="ET" both />{note ? <span className="text-13">{note}</span> : null}</span>],
          ...facts,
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
