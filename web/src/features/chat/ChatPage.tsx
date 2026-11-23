import { useParams } from '@tanstack/react-router'
import { useChatSource } from '@/domain/chat/source'
import { useMediaQuery } from '@/shared/hooks/useMediaQuery'
import { PageHead } from '@/shared/ui/PageHead'
import { ConversationList } from './ConversationList'
import { Thread } from './Thread'

const GONE = 'This conversation is not one of yours, or it no longer exists.'

export function ChatPage() {
  const { id } = useParams({ strict: false })
  const phone = useMediaQuery('(max-width: 820px)')
  const source = useChatSource()
  const conv = id ? source.conversations().find((c) => c.id === id) : undefined
  const thread = conv ? <Thread key={conv.id} conv={conv} /> : <p>{id ? GONE : 'Choose a conversation.'}</p>
  const list = <ConversationList active={conv?.id} href={(c) => `/chat/${c}`} />
  if (phone)
    return (
      <div data-chat="">
        {id ? <PageHead title={conv?.title ?? 'Chat'} parent={{ to: '/chat', label: 'Chat' }} /> : <PageHead title="Chat" />}
        {id ? <div className="tf-chat-page flex flex-col">{thread}</div> : list}
      </div>
    )
  return (
    <div data-chat="">
      <PageHead title="Chat" />
      <div className="grid gap-6 @min-[48rem]:grid-cols-[18rem_minmax(0,1fr)] @min-[68rem]:grid-cols-[18rem_minmax(0,1fr)_14rem]">
        <section aria-label="Conversations">{list}</section>
        <section aria-label={conv ? conv.title : 'Conversation'} className="tf-chat-page flex flex-col rounded-card bg-surface2">
          {thread}
        </section>
        {conv ? (
          <section aria-label="People" className="@max-[68rem]:hidden">
            <ul className="grid gap-2">
              {conv.members.map((m) => (
                <li key={m.id}>{source.name(m.id)}</li>
              ))}
            </ul>
          </section>
        ) : null}
      </div>
    </div>
  )
}
