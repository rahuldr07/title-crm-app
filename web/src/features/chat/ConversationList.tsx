import { useId, useState } from 'react'
import { chatRefusal, clockIn, isMuted, presenceSentence, type Conversation } from '@/domain/chat/chat'
import { useSession } from '@/domain/auth/SessionProvider'
import { useChatSource } from '@/domain/chat/source'
import { useGo } from '@/shared/hooks/useGo'
import { cn } from '@/shared/lib/cn'
import { initials } from '@/shared/lib/format'
import { Btn } from '@/shared/ui/Button'
import { Switch } from '@/shared/ui/Controls'
import { Input } from '@/shared/ui/Input'
import { List, ListItem } from '@/shared/ui/List'
import { useUi } from '@/shared/ui/UiProvider'
import { noticesBlocked, noticesOn, noticesSupported, setNotices } from './browserNotice'
import { dayLabel, DOT, unreadOf, zoneFor } from './chatText'
import { NewGroupDialog } from './NewGroupDialog'
import { NewMessageDialog } from './NewMessageDialog'

const SECTIONS: [string, (c: Conversation) => boolean][] = [
  ['Pinned', (c) => c.pinned],
  ['Direct', (c) => c.kind === 'direct'],
  ['Rooms and groups', (c) => c.kind === 'room' || c.kind === 'group'],
  ['Announcements', (c) => c.kind === 'announce'],
]

function Flag({ c, n }: { c: Conversation; n: number }) {
  if (!n) return null
  if (c.kind !== 'direct' && c.mentions)
    return (
      <span className="grid h-5 min-w-5 place-items-center rounded-full bg-danger-text px-1.5 text-xs font-semibold text-card">
        @<span className="sr-only">{`, ${c.mentions} ${c.mentions === 1 ? 'mention' : 'mentions'} of you`}</span>
      </span>
    )
  if (c.kind === 'direct')
    return (
      <span className="grid h-5 min-w-5 place-items-center rounded-full bg-danger-text px-1.5 text-xs font-semibold text-card">
        {n}
        <span className="sr-only"> unread</span>
      </span>
    )
  return (
    <span className="block h-2.5 w-2.5 rounded-full bg-primary">
      <span className="sr-only">Unread</span>
    </span>
  )
}

function Notices({ me }: { me: string }) {
  const [on, setOn] = useState(() => noticesOn(me))
  const id = useId()
  const blocked = noticesBlocked()
  return (
    <List>
      <ListItem
        title="Browser notifications"
        detail={
          <span id={id}>
            {blocked
              ? 'This browser blocks notifications from Title CRM. Allow them in the site settings, then turn this on.'
              : 'Show a direct message or a mention while Title CRM is in the background.'}
          </span>
        }
        right={<Switch label="Browser notifications" describedBy={id} checked={on} disabled={blocked} onChange={(next) => void setNotices(me, next).then(setOn)} />}
      />
    </List>
  )
}

export function ConversationList({ active, open, href }: { active?: string | undefined; open?: (id: string) => void; href?: (id: string) => string }) {
  const source = useChatSource()
  const { me, can, account } = useSession()
  const zone = zoneFor(can('all'), me.dep.length)
  const [q, setQ] = useState('')
  const { openModal, closeModal } = useUi()
  const navigate = useGo()
  const opened = (id: string) => {
    closeModal()
    if (open) open(id)
    else navigate({ to: '/chat/$id', params: { id } })
  }
  const needle = q.trim().toLowerCase()
  const shown = source.conversations().filter((c) => (needle ? c.title.toLowerCase().includes(needle) : !c.hidden || c.mentions > 0 || (c.kind === 'direct' && !isMuted(c, source.now()) && unreadOf(c, source.me) > 0)))
  const used = new Set<string>()
  const groups = SECTIONS.map(([name, test]) => {
    const items = shown.filter((c) => !used.has(c.id) && test(c))
    for (const c of items) used.add(c.id)
    return { name, items: items.sort((a, b) => (b.lastAt?.getTime() ?? 0) - (a.lastAt?.getTime() ?? 0)) }
  }).filter((g) => g.items.length)
  const row = (c: Conversation) => {
    const n = unreadOf(c, source.me)
    const other = c.kind === 'direct' ? c.members.find((m) => m.id !== source.me)?.id : undefined
    const p = other ? source.presence(other) : null
    const said = p ? presenceSentence(p, zone, source.now()) : undefined
    const last = c.last
    const who = !last ? '' : last.authorId === source.me ? 'You: ' : c.kind === 'direct' ? '' : `${source.name(last.authorId).split(' ')[0] ?? ''}: `
    const line = last ? who + (last.removed ? 'Message removed' : last.line) : 'No messages yet'
    const go = href ? { href: href(c.id) } : { onClick: () => open?.(c.id) }
    return (
      <ListItem
        key={c.id}
        icon={
          <span aria-hidden title={said} data-state={p ? DOT[p.kind] : undefined} className={cn('tf-avatar tf-avatar--brand', c.id === active && 'ring-2 ring-primary')}>
            {initials(c.title)}
          </span>
        }
        title={
          <>
            {c.title}
            {said ? <span className="sr-only">{`, ${said}`}</span> : null}
            {c.id === active ? <span className="sr-only"> (open)</span> : null}
          </>
        }
        detail={<span className={cn('block truncate', n ? 'font-semibold text-foreground' : undefined)}>{line}</span>}
        right={
          <span className="grid justify-items-end gap-1.5 text-13 text-ink2 tabular-nums">
            {c.lastAt ? (dayLabel(c.lastAt, source.now(), zone) === 'Today' ? clockIn(c.lastAt, zone) : dayLabel(c.lastAt, source.now(), zone)) : null}
            <Flag c={c} n={n} />
          </span>
        }
        {...go}
      />
    )
  }
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap gap-2">
        <Btn size="sm" onClick={() => openModal({ title: 'New message', body: <NewMessageDialog onOpen={opened} onCancel={closeModal} /> })}>
          New message
        </Btn>
        <Btn
          size="sm"
          variant="outline"
          disabled={!source.groups}
          why={chatRefusal('chat.no_group_permission', source.lead ?? undefined)}
          onClick={() => openModal({ title: 'New group', body: <NewGroupDialog onOpen={opened} onCancel={closeModal} /> })}
        >
          New group
        </Btn>
      </div>
      <Input type="search" label="Find a conversation" placeholder="Find a person, room or group" value={q} onChange={(e) => setQ(e.target.value)} />
      {groups.length ? (
        groups.map((g) => (
          <section key={g.name} aria-label={g.name} className="grid gap-2">
            <h3 className="px-2 pt-1 text-13 font-semibold text-ink2">{g.name}</h3>
            <List>{g.items.map(row)}</List>
          </section>
        ))
      ) : (
        <p className="px-2 py-6 text-center text-sm text-ink2">{needle ? `No conversation matches “${q.trim()}”. Clear the search to see them all.` : 'No conversations yet.'}</p>
      )}
      {account && noticesSupported() ? <Notices me={source.me} /> : null}
    </div>
  )
}
