import { useSession } from '@/domain/auth/SessionProvider'
import { messageCount } from '@/domain/chat/chat'
import { openChat } from '@/domain/chat/chatPanel'
import { ORDER_START, useChatSource, type OrderThread } from '@/domain/chat/source'
import { useGo } from '@/shared/hooks/useGo'
import { useMediaQuery } from '@/shared/hooks/useMediaQuery'
import { Btn, LinkButton } from '@/shared/ui/Button'

function useThread(orderId: string | undefined): { t: OrderThread | null; open: (() => void) | null } {
  const source = useChatSource()
  const { can } = useSession()
  const navigate = useGo()
  const phone = useMediaQuery('(max-width: 820px)')
  const t = orderId && can('chat.use') ? (source.orderThread?.(orderId) ?? null) : null
  if (!t || !(t.member || t.order.works)) return { t, open: null }
  const id = t.member && t.id ? t.id : ORDER_START + (orderId ?? '')
  return { t, open: () => (phone ? navigate({ to: '/chat/$id', params: { id } }) : openChat(id)) }
}

export function DiscussButton({ orderId }: { orderId: string | undefined }) {
  const { open } = useThread(orderId)
  return open ? (
    <Btn variant="outline" size="sm" onClick={open}>
      Discuss
    </Btn>
  ) : null
}

export function ThreadLine({ orderId }: { orderId: string | undefined }) {
  const { t, open } = useThread(orderId)
  if (!t?.count) return null
  const words = `${messageCount(t.count)} in the thread`
  return <p className="m-0 text-13">{open ? <LinkButton onClick={open}>{words}</LinkButton> : words}</p>
}
