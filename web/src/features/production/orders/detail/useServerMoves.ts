import { createElement } from 'react'
import { useUi } from '@/shared/ui/UiProvider'
import { useBook } from '@/domain/clients/clientBook'
import { statusKey } from '@/domain/clients/clients.map'
import { statusName, useStatuses } from '@/domain/company/statuses'
import { useSession } from '@/domain/auth/SessionProvider'
import { orderRefusal, useOrderBook } from '@/domain/orders/orderBook'
import { moveTargets, ownTargets, reopenTargets, type Failure } from '@/domain/orders/orderMoves'
import { useOrderWrites } from '@/domain/orders/useOrdersServer'
import type { EditedOrder } from '@/domain/orders/orders'
import { MoveForm, ReasonForm } from './ServerOrderForms'

export function useServerMoves(held: EditedOrder | undefined) {
  const { statusDetail } = useBook()
  const statuses = useStatuses()
  const writes = useOrderWrites()
  const { toast, openModal, closeModal } = useUi()
  const srv = held?.srv
  const wireStatuses = Object.values(statusDetail)
  const { caps } = useOrderBook()
  const me = useSession().account?.account_id ?? null
  const sv = srv?.viewer ?? null
  const targets = sv ? sv.targets.map((t) => t.code) : srv && wireStatuses.length ? moveTargets(srv, wireStatuses) : []
  const serverMoves = (sv || caps.move || !srv ? targets : ownTargets(srv.code, targets, srv.stages, me)).map(statusKey)
  const statusesOff = srv && !wireStatuses.length ? 'The statuses could not be read from the server, so moving this order is off. Reload to try again.' : null
  const notYours = targets.length && !serverMoves.length ? 'You can move an order on only from a stage you hold; anything else is for a lead or an admin.' : null
  const moveOff = sv ? (sv.targets.length ? null : (sv.refusals.move ?? notYours)) : srv ? (orderRefusal(caps.move ? 'move' : 'moveOwn', 'Moving an order') ?? statusesOff ?? notYours) : null
  const cancelOff = srv ? (orderRefusal('cancel', 'Cancelling an order') ?? statusesOff) : null
  const reopenOff = srv ? orderRefusal('reopen', 'Reopening an order') : null
  const name = (k: string) => statusName(k, statuses)
  const needsReason = (key: string): boolean =>
    sv ? sv.targets.some((t) => statusKey(t.code) === key && t.needsReason) : wireStatuses.some((x) => statusKey(x.code) === key && x.needs_reason)
  const choices = (keys: readonly string[]) => keys.map((k) => ({ key: k, name: name(k), needsReason: needsReason(k) }))

  const run = async (order: string, work: () => Promise<{ failure: Failure | null }>, done: string): Promise<string | null> => {
    const out = await work()
    if (out.failure?.stale) {
      closeModal()
      toast({ title: 'Someone else changed this order', rec: order, text: out.failure.message, tone: 'warn' })
      return null
    }
    if (out.failure) return out.failure.message
    closeModal()
    toast({ title: done, rec: order })
    return null
  }

  return {
    wireStatuses,
    serverMoves,
    moveOff,
    cancelOff,
    reopenOff,
    openMove: () => {
      if (!held) return
      const o = held
      openModal({
        title: `Move ${o.id}`,
        body: createElement(MoveForm, {
          order: o.id,
          choices: choices(serverMoves),
          onCancel: closeModal,
          onSubmit: (to, reason, why) => run(o.id, () => writes.move(o, to, reason, why), `Moved to ${name(to)}`),
        }),
      })
    },
    openCancel: () => {
      if (!held) return
      const o = held
      openModal({
        title: `Cancel ${o.id}`,
        body: createElement(ReasonForm, {
          verb: 'Cancel order',
          hint: 'A cancelled order is closed. The reason is kept in its history.',
          onCancel: closeModal,
          onSubmit: (_to, reason, why) => run(o.id, () => writes.cancel(o, reason, why), 'Order cancelled'),
        }),
      })
    },
    openReopen: () => {
      if (!held) return
      const o = held
      openModal({
        title: `Reopen ${o.id}`,
        body: createElement(ReasonForm, {
          verb: 'Reopen order',
          hint: 'A sent order goes back into the pipeline. The reason is kept in its history.',
          choices: choices(reopenTargets(wireStatuses).map((x) => statusKey(x.code))),
          onCancel: closeModal,
          onSubmit: (to, reason, why) => run(o.id, () => writes.reopen(o, reason, to, why), 'Order reopened'),
        }),
      })
    },
  }
}
