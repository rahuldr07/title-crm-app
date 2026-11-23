import { memberOf, unread, type Conversation } from '@/domain/chat/chat'
import { useChatSource } from '@/domain/chat/source'
import { List, ListItem } from '@/shared/ui/List'

const unreadFor = (c: Conversation, me: string): number => {
  const m = memberOf(c, me)
  return m ? unread(c, m) : 0
}

export function ChatList({ open, href }: { open?: (id: string) => void; href?: (id: string) => string }) {
  const { conversations, me } = useChatSource()
  return (
    <List>
      {conversations()
        .filter((c) => !c.hidden)
        .map((c) => {
          const n = unreadFor(c, me)
          const go = href ? { href: href(c.id) } : { onClick: () => open?.(c.id) }
          return <ListItem key={c.id} title={c.title} right={n ? `${n} unread` : null} {...go} />
        })}
    </List>
  )
}

export function ChatThread({ conv }: { conv: Conversation }) {
  const source = useChatSource()
  const { messages } = source.messages(conv.id, 0)
  if (!messages.length) return <p>No messages yet.</p>
  return (
    <ol className="grid gap-3" aria-label={`Messages in ${conv.title}`}>
      {messages.map((m) => (
        <li key={m.id}>
          <b>{source.name(m.authorId)}</b> {m.removedAt ? 'Message removed' : m.body}
        </li>
      ))}
    </ol>
  )
}
