import { useParams } from '@tanstack/react-router'
import { useCallback } from 'react'
import { ORDER_START, useChatSource } from '@/domain/chat/source'
import { useGo } from '@/shared/hooks/useGo'
import { useMediaQuery } from '@/shared/hooks/useMediaQuery'
import { Btn } from '@/shared/ui/Button'
import { PageHead } from '@/shared/ui/PageHead'
import { useUi } from '@/shared/ui/UiProvider'
import { ConversationList } from './ConversationList'
import { Details } from './Details'
import { OrderStart } from './OrderStart'
import { Thread } from './Thread'

const GONE = 'This conversation is not one of yours, or it no longer exists.'

export function ChatPage() {
  const { id } = useParams({ strict: false })
  const phone = useMediaQuery('(max-width: 820px)')
  const source = useChatSource()
  const conv = id ? source.conversations().find((c) => c.id === id) : undefined
  const { openModal, closeModal } = useUi()
  const navigate = useGo()
  const gone = () => {
    closeModal()
    navigate({ to: '/chat' })
  }
  const reach = useCallback((to: string) => navigate({ to: '/chat/$id', params: { id: to }, replace: true }), [navigate])
  const start = !conv && id?.startsWith(ORDER_START) ? id.slice(ORDER_START.length) : null
  const details = conv ? (
    <Btn variant="outline" size="sm" className="@min-[68rem]:hidden" onClick={() => openModal({ title: 'Conversation details', body: <Details id={conv.id} onGone={gone} /> })}>
      Details
    </Btn>
  ) : null
  const thread = conv ? <Thread key={conv.id} conv={conv} /> : start ? <OrderStart key={start} orderId={start} onOpen={reach} /> : <p>{!id ? 'Choose a conversation.' : source.ready ? GONE : 'Loading the conversation…'}</p>
  const list = <ConversationList active={conv?.id} href={(c) => `/chat/${c}`} />
  if (phone)
    return (
      <div data-chat="">
        {id ? <PageHead title={conv?.title ?? (start ? 'Order thread' : 'Chat')} parent={{ to: '/chat', label: 'Chat' }} actions={details} /> : <PageHead title="Chat" />}
        {id ? <div className="tf-chat-page flex flex-col">{thread}</div> : list}
      </div>
    )
  return (
    <div data-chat="">
      <PageHead title="Chat" actions={details} />
      <div className="grid gap-6 @min-[48rem]:grid-cols-[18rem_minmax(0,1fr)] @min-[68rem]:grid-cols-[18rem_minmax(0,1fr)_18rem]">
        <section aria-label="Conversations">{list}</section>
        <section aria-label={conv ? conv.title : 'Conversation'} className="tf-chat-page flex flex-col rounded-card bg-surface2">
          {thread}
        </section>
        {conv ? (
          <section aria-label="Details" className="@max-[68rem]:hidden">
            <Details key={conv.id} id={conv.id} onGone={gone} />
          </section>
        ) : null}
      </div>
    </div>
  )
}
