import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import { BODY_MAX, chatRefusal, firstLine, mayPost, presenceSentence, type Conversation, type Message, type Zone } from '@/domain/chat/chat'
import { useChatSource } from '@/domain/chat/source'
import { useMediaQuery } from '@/shared/hooks/useMediaQuery'
import { Btn, IconButton } from '@/shared/ui/Button'
import { Glyph } from '@/shared/ui/IntentIcon'
import { MentionInput } from '@/shared/ui/MentionInput'
import { inserted, suggestions } from './chatText'

const COUNT_FROM = 3800

const AWAY = new Set(['leave', 'off', 'break'])

const lower = (s: string): string => (s ? `${s[0]?.toLowerCase() ?? ''}${s.slice(1)}` : s)

export function Composer({ conv, zone, reply, editing, onDone }: { conv: Conversation; zone: Zone; reply: Message | null; editing: Message | null; onDone: () => void }) {
  const source = useChatSource()
  const coarse = useMediaQuery('(pointer: coarse)')
  const box = useRef<HTMLTextAreaElement>(null)
  const ids = useId()
  const [text, setText] = useState(editing?.body ?? '')
  const [said, setSaid] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (editing || reply) box.current?.focus()
  }, [editing, reply])
  if (!mayPost(conv, source.me, source.announce)) {
    const owner = conv.members.find((m) => m.owner)
    return (
      <p className="m-4 rounded-card bg-surface2 px-3.5 py-3 text-sm text-ink2">
        Only people who make announcements post here.{owner ? ` Write to ${source.name(owner.id)} directly if something is unclear.` : ''}
      </p>
    )
  }
  const other = conv.kind === 'direct' ? conv.members.find((m) => m.id !== source.me) : undefined
  const presence = other ? source.presence(other.id) : null
  const away = other && presence && AWAY.has(presence.kind) ? `${source.name(other.id).split(' ')[0] ?? ''} is ${lower(presenceSentence(presence, zone, source.now()))}. They will see this when they are back.` : null
  const people = conv.members.filter((m) => m.id !== source.me).map((m) => ({ id: m.id, name: source.name(m.id) }))
  const long = text.length > BODY_MAX
  const blank = !text.trim()
  const send = async () => {
    if (blank) return setSaid('Write a message first.')
    if (long || busy) return
    setBusy(true)
    const r = editing ? await source.edit(conv.id, editing.id, text) : await source.send(conv.id, text, crypto.randomUUID(), reply?.id)
    setBusy(false)
    setSaid(r)
    if (r) return
    setText('')
    onDone()
    box.current?.focus()
  }
  const keys = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Escape' && (editing || reply)) {
      e.preventDefault()
      onDone()
      return
    }
    if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing || coarse) return
    e.preventDefault()
    void send()
  }
  const about = [text.length >= COUNT_FROM ? `${ids}-n` : '', said ? `${ids}-r` : ''].filter(Boolean).join(' ') || undefined
  return (
    <div className="flex-none px-4 pt-2 pb-4">
      {away ? (
        <p className="mb-2 rounded-card bg-warning-soft px-3.5 py-3 text-sm text-warning-text" id={`${ids}-a`}>
          {away}
        </p>
      ) : null}
      {reply || editing ? (
        <div className="mb-1.5 flex items-center gap-2 px-2 text-13 text-ink2">
          <span className="min-w-0 flex-1 truncate">{editing ? 'Editing your message' : `Replying to ${source.name(reply?.authorId ?? '')}: ${firstLine(reply?.body ?? '')}`}</span>
          <Btn variant="ghost" size="sm" onClick={onDone}>
            Cancel
          </Btn>
        </div>
      ) : null}
      {said ? (
        <p role="alert" id={`${ids}-r`} className="mb-1.5 px-2 text-13 text-danger-text">
          {said}
        </p>
      ) : null}
      <div className="grid gap-0.5 rounded-sheet border border-control bg-card py-1.5 pr-1.5 pl-2 focus-within:border-ring focus-within:inset-ring-1 focus-within:inset-ring-ring">
        <MentionInput
          inputRef={box}
          label={`Message ${conv.title}`}
          placeholder={`Message ${conv.title}`}
          rows={2}
          className="max-h-36 min-h-10 px-2.5 pt-2 pb-1 text-15 placeholder:text-placeholder"
          value={text}
          onChange={setText}
          suggest={(before) => suggestions(before, people, conv.kind === 'room' || conv.kind === 'group', source.orders)}
          insert={(o) => (o.v === 'here' ? '@here ' : inserted(o, people.some((p) => p.id === o.v)))}
          onKeyDown={keys}
          aria-describedby={[about, away ? `${ids}-a` : ''].filter(Boolean).join(' ') || undefined}
        />
        <div className="flex items-center gap-1">
          <span className="ml-1.5 flex-1 text-xs text-ink2" id={`${ids}-n`}>
            {text.length >= COUNT_FROM ? `${text.length.toLocaleString('en-US')} of ${BODY_MAX.toLocaleString('en-US')} characters` : coarse ? '' : 'Enter sends, Shift+Enter adds a line'}
          </span>
          <IconButton
            size="sm"
            variant="primary"
            label={editing ? 'Save edit' : 'Send'}
            disabled={long}
            why={chatRefusal('chat.too_long')}
            onClick={() => void send()}
          >
            <Glyph>
              <path d="M2.5 8 13.5 2.5 10 13.5 7.5 9z" />
            </Glyph>
          </IconButton>
        </div>
      </div>
    </div>
  )
}
