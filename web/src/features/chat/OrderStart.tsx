import { useEffect } from 'react'
import type { Conversation } from '@/domain/chat/chat'
import { useSession } from '@/domain/auth/SessionProvider'
import { ORDER_START, useChatSource } from '@/domain/chat/source'
import { zoneFor } from './chatText'
import { Composer } from './Composer'
import { OrderCard } from './OrderCard'

export function OrderHeader({ orderId }: { orderId: string | null | undefined }) {
  const t = useChatSource().orderThread?.(orderId ?? '')
  return orderId && t ? (
    <div className="flex-none px-4">
      <OrderCard order={t.order} />
    </div>
  ) : null
}

export function OrderStart({ orderId, onOpen }: { orderId: string; onOpen: (id: string) => void }) {
  const source = useChatSource()
  const { me, can } = useSession()
  const t = source.orderThread?.(orderId)
  const open = t?.member ? t.id : null
  useEffect(() => {
    if (open) onOpen(open)
  }, [open, onOpen])
  if (!t) return <p className="px-4 py-6 text-center text-sm text-ink2">Loading the order…</p>
  const conv: Conversation = {
    id: ORDER_START + orderId,
    kind: 'order',
    title: t.order.id,
    orderId,
    lastSeq: 0,
    lastAt: null,
    members: [{ id: source.me, owner: false, lastReadSeq: 0, readAt: null }],
    whoAdds: 'owners',
    mentions: 0,
    mutedUntil: null,
    pinned: false,
    hidden: false,
    last: null,
  }
  const said = !t.order.works
    ? 'Only people who work this order can post in its thread. Ask someone on the order to add what you need.'
    : t.count
      ? `${t.count} ${t.count === 1 ? 'message' : 'messages'} in this thread. Post to join it and read them.`
      : 'No messages yet. Your first message starts this order’s thread for everyone on it.'
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <OrderHeader orderId={orderId} />
      <p className="flex-1 px-4 py-6 text-center text-sm text-ink2">{said}</p>
      {t.order.works ? <Composer conv={conv} zone={zoneFor(can('all'), me.dep.length)} reply={null} editing={null} onDone={() => undefined} /> : null}
    </div>
  )
}
