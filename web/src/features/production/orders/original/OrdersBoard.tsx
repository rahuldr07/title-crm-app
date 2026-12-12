import { useState } from 'react'
import type { Order, OrderStatus } from '@/data/types'
import { curStageOf } from '@/domain/assignment/sla'
import { useSession } from '@/domain/auth/SessionProvider'
import { useStageName } from '@/domain/company/naming'
import { statusName, useStatuses } from '@/domain/company/statuses'
import { useWorkflow } from '@/domain/company/workflow'
import { statusKey } from '@/domain/clients/clients.map'
import { orderAsEdited, orderById, type OrderActor } from '@/domain/orders/orders'
import { setOrderField } from '@/domain/orders/orderWrites'
import { deliveryOf, dueMeta, isOpen, standingOf } from '@/domain/orders/orderState'
import { BOARD_FOLD } from '@/domain/orders/stageCounts'
import { stageKind } from '@/domain/orders/statusGlyph'
import { now } from '@/shared/lib/clock'
import { TZ, fmtTime } from '@/shared/lib/format'
import { Chip, LateChip } from '@/shared/ui/Chip'
import { Fault } from '@/shared/ui/Fault'
import { Kanban } from '@/shared/ui/Kanban'
import { LinkButton } from '@/shared/ui/Button'
import { useUi } from '@/shared/ui/UiProvider'
import { ProductCode } from '@/features/production/orders/ProductCode'
import { ReasonForm } from '@/features/production/orders/detail/StepForms'
import { capped } from '@/features/production/orders/boardCap'
import { withOf, yourPart } from './orderRows'
import { asksReason, boardColumnOf, boardColumns, boardLanes, boardMove, boardRefusal, cardDay, retiredRefusal } from '@/features/production/orders/orderBoard'

function CardDue({ o }: { o: Order }) {
  const { tone, rel, late } = dueMeta(o.due, deliveryOf(o), standingOf(o))
  const when = `${cardDay(o.due, now())} ${fmtTime(o.due)} ${TZ}`
  return (
    <span className={`tf-due tf-due--${tone}`}>
      {late && tone === 'late' ? <LateChip for={late} /> : <span className="tf-due__rel">{rel || when}</span>}
      {rel ? <span className="tf-due__when">{when}</span> : null}
    </span>
  )
}

function WaitAsk({ me, o, to, name, close }: { me: OrderActor; o: Order; to: string; name: string; close: () => void }) {
  const { toast } = useUi()
  const [fault, setFault] = useState<string | null>(null)
  return (
    <div className="grid gap-2">
      <ReasonForm
        label={`Why ${o.id} goes to ${name}`}
        verb={`Move to ${name}`}
        busy={false}
        onCancel={close}
        onSend={(reason) => {
          const refused = setOrderField(me, o.id, 'stt', to as OrderStatus, reason)
          setFault(refused)
          if (refused) return
          toast({ title: `Moved to ${name}`, rec: o.id })
          close()
        }}
      />
      <Fault text={fault} />
    </div>
  )
}

const BOARD_CAP = 5

export function OrdersBoard({ orders, onOpen, onAll, nameOf, at }: { orders: readonly Order[]; onOpen: (id: string) => void; onAll: (stage: string) => void; nameOf: (id: string) => string; at: Date }) {
  const { me, can } = useSession()
  const lead = can('all')
  const statuses = useStatuses()
  const stageName = useStageName()
  const open = orders.filter(isOpen)
  const retired = useWorkflow().statuses.flatMap((s) => (s.retired ? [statusKey(s.code)] : []))
  const columns = boardColumns(statuses, open.map((o) => o.stt))
  const { shown, counts } = capped(open, boardColumnOf, BOARD_CAP)
  return (
    <Kanban
      label="Orders by stage, scrolls sideways"
      columns={columns.map(([key, [name]]) => {
        const count = counts.get(key) ?? 0
        return {
          key,
          label: name,
          empty: `No open orders are on ${name}.`,
          count,
          more: count > BOARD_CAP ? (
            <LinkButton className="tf-board__more self-start pointer-coarse:min-h-11 max-sm:min-h-11" label={`See all ${count} orders on ${name} in the list`} onClick={() => onAll([key, ...Object.keys(BOARD_FOLD).filter((k) => BOARD_FOLD[k] === key)].join('|'))}>
              See all {count} in the list
            </LinkButton>
          ) : undefined,
        }
      })}
      lanes={boardLanes(columns)}
      items={shown}
      idOf={(o) => o.id}
      columnOf={boardColumnOf}
      nameOf={(o) => `Order ${o.id}`}
      canMove={(o, to) => {
        const base = orderById(o.id)
        return base ? (retiredRefusal(o, to, retired, statusName(to, statuses)) ?? boardRefusal(me, orderAsEdited(base), to)) : 'That order is not here.'
      }}
      onMove={(o, to) =>
        asksReason(o, to) ? { ask: (close: () => void) => <WaitAsk me={me} o={o} to={to} name={statusName(to, statuses)} close={close} /> } : boardMove(me, o.id, to)
      }
      moved={(o, to) => ({ title: `Moved to ${statusName(to, statuses)}`, rec: o.id })}
      renderCard={(o) => {
        const from = stageKind(o.stt) === 'waiting' ? curStageOf(o) : null
        const w = withOf(o, at, nameOf)
        const mine = lead ? null : yourPart(o, me, w, stageName).mine
        return (
          <>
            <LinkButton className="justify-start font-semibold tabular-nums" label={`Open order ${o.id}`} onClick={() => onOpen(o.id)}>
              {o.id}
            </LinkButton>
            <span className="text-13">{o.prop || [o.co, o.st].filter(Boolean).join(', ')}</span>
            <span className="text-13">
              {o.cl} · <ProductCode code={o.pr} />
            </span>
            {mine === null ? null : (
              <span>
                <Chip kind={mine ? 'b' : 'n'} plain>
                  {mine ? 'At my stage' : 'View only'}
                </Chip>
              </span>
            )}
            <span className="flex items-end justify-between gap-2">
              {from ? <span className="text-13">From {stageName(from)}</span> : <CardDue o={o} />}
              <span className="min-w-0 truncate text-13 text-ink2">{w.who}</span>
            </span>
          </>
        )
      }}
    />
  )
}
