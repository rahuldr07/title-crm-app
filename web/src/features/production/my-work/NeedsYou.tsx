import { useStageName } from '@/domain/company/naming'
import { useEffect, useRef, useState } from 'react'
import { Avatar } from '@/shared/ui/Avatar'
import { Btn, Press } from '@/shared/ui/Button'
import { Textarea } from '@/shared/ui/Controls'
import { Chip } from '@/shared/ui/Chip'
import { UPDKIND } from '@/data/production'
import { personById, whoName } from '@/domain/people/roster'
import { fmtDate } from '@/shared/lib/format'
import { fromYourDepartment, useUpdates } from './updates'
import {
  conversations,
  markRead,
  sendMessage,
  threadWith,
  unreadFrom,
  useChats,
} from './chats'
import type { Person, Update } from '@/data/types'
import { Note } from '@/shared/ui/Layout'
import { cn } from '@/shared/lib/cn'

function UnreadDot({ n }: { n: number }) {
  return n ? (
    <span className="inline-grid h-5 min-w-5 place-items-center rounded-full bg-destructive px-1.5 text-xs font-bold text-destructive-foreground" aria-label={`${n} unread`}>
      {n}
    </span>
  ) : null
}

export function NeedsYou({ me }: { me: Person }) {
  const chats = useChats()
  const stageName = useStageName()
  const updates = fromYourDepartment(useUpdates(), me)
  const [withId, setWithId] = useState<string | null>(null)

  if (withId) {
    return (
      <Chat
        me={me}
        other={withId}
        context={updates.filter((u) => u.who === withId).slice(0, 1)}
        onBack={() => setWithId(null)}
      />
    )
  }

  const talks = conversations(chats, me.id)

  return (
    <>
      {talks.length ? (
        <>
          <h3 className="m-0 mb-2 text-sm font-semibold">Messages</h3>
          <div className="tf-list mb-4">
            {talks.map((c) => (
              <Press
                key={c.other}
                className="w-full text-left"
                label={`${whoName(c.other)} — ${c.last.from === me.id ? 'You: ' : ''}${c.last.b}${c.unread ? `, ${c.unread} unread` : ''}`}
                onClick={() => setWithId(c.other)}
              >
                <span>
                  <Avatar name={whoName(c.other)} />
                </span>
                <span>
                  <b className="text-sm">{whoName(c.other)}</b>
                  <small className="truncate">
                    {c.last.from === me.id ? 'You: ' : ''}
                    {c.last.b}
                  </small>
                </span>
                <span>
                  <UnreadDot n={c.unread} />
                </span>
              </Press>
            ))}
          </div>
        </>
      ) : null}

      <h3 className="m-0 mb-2 text-sm font-semibold">From your department</h3>
      {updates.length ? (
        <div className="tf-list">
          {updates.map((u) => (
            <Press
              key={u.id}
              className="w-full text-left"
              title={`Chat with ${whoName(u.who)}`}
              label={`${u.kind}: ${whoName(u.who)} — ${u.b}, ${fmtDate(u.d)}${unreadFrom(chats, me.id, u.who) ? `, ${unreadFrom(chats, me.id, u.who)} unread` : ''}. Chat`}
              onClick={() => setWithId(u.who)}
            >
              <span>
                <Chip kind={UPDKIND[u.kind] ?? 'n'}>{u.kind}</Chip>
              </span>
              <span>
                <b className="text-sm">{whoName(u.who)}</b>
                <small>{u.b}</small>
                <small>{fmtDate(u.d)}</small>
              </span>
              <span className="flex items-center gap-2">
                <UnreadDot n={unreadFrom(chats, me.id, u.who)} />
                <span className="text-13 font-semibold whitespace-nowrap text-primary">Chat →</span>
              </span>
            </Press>
          ))}
        </div>
      ) : (
        <Note size="body" margin={0}>
          Nothing from the rest of {stageName(me.dep[0] ?? '') || 'your department'} recently.
        </Note>
      )}
    </>
  )
}

function Chat({
  me,
  other,
  context,
  onBack,
}: {
  me: Person
  other: string
  context: Update[]
  onBack: () => void
}) {
  const chats = useChats()
  const thread = threadWith(chats, me.id, other)
  const person = personById(other)
  const first = (person?.n ?? 'them').split(' ')[0]
  const [draft, setDraft] = useState('')
  const log = useRef<HTMLDivElement>(null)
  const stageName = useStageName()

  useEffect(() => {
    markRead(me.id, other)
    if (log.current) log.current.scrollTop = log.current.scrollHeight
  }, [me.id, other, thread.length])

  const send = () => {
    if (sendMessage(me.id, other, draft)) setDraft('')
  }

  return (
    <>
      <div className="mb-3 flex items-center gap-2.5 border-b border-border pb-3">
        <Btn variant="outline" size="sm" onClick={onBack}>
          ← Back
        </Btn>
        <Avatar name={person?.n ?? null} />
        <span className="min-w-0">
          <b className="text-sm">{person?.n ?? 'Unknown person'}</b>
          <div className="mt-0.5 text-13">{person?.dep.map(stageName).join(', ') || 'No department'}</div>
        </span>
      </div>

      <div ref={log} className="flex max-h-[min(46vh,380px)] min-h-40 flex-col gap-2 overflow-y-auto p-0.5 pb-2" role="log" aria-live="polite" aria-label={`Chat with ${first}`}>
        {context.map((u) => (
          <div key={u.id} className="mb-1 flex items-start gap-2 rounded-md border border-dashed border-border bg-muted px-3 py-2.5 text-13">
            <Chip kind={UPDKIND[u.kind] ?? 'n'}>{u.kind}</Chip>
            <span>{u.b}</span>
          </div>
        ))}
        {thread.length ? (
          thread.map((m) => (
            <div key={m.seq} className={cn('max-w-[80%] rounded-lg px-3 py-2 text-sm leading-[1.45] whitespace-pre-wrap wrap-anywhere', m.from === me.id ? 'self-end rounded-br-sm bg-tone-brand-soft' : 'self-start rounded-bl-sm border border-border bg-muted')}>
              {m.b}
            </div>
          ))
        ) : (
          <p className="my-auto text-center text-13">No messages yet. Say hello to {first}.</p>
        )}
      </div>

      <div className="mt-2.5 flex items-end gap-2 border-t border-border pt-3">
        <Textarea
          className="resize-none text-sm"
          rows={2}
          label={`Message ${first}`}
          placeholder={`Message ${first}`}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault()
              send()
            }
          }}
        />
        <Btn onClick={send} disabled={!draft.trim()} why="Write a message first.">
          Send
        </Btn>
      </div>
    </>
  )
}
