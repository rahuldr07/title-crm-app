import { Fragment, useEffect, useLayoutEffect, useRef, useState, useTransition } from 'react'
import { chatRefusal, clockIn, isMuted, memberOf, type Conversation, type Message as Msg } from '@/domain/chat/chat'
import { useSession } from '@/domain/auth/SessionProvider'
import { useChatSource } from '@/domain/chat/source'
import { Btn } from '@/shared/ui/Button'
import { announceOf, rowsOf, seenLine, zoneFor } from './chatText'
import { Composer } from './Composer'
import { Message } from './Message'
import { OrderHeader } from './OrderStart'

const FOLD_MS = 500

const NEAR = 120

export function Thread({ conv }: { conv: Conversation }) {
  const source = useChatSource()
  const { me, can } = useSession()
  const zone = zoneFor(can('all'), me.dep.length)
  const [page, setPage] = useState(0)
  const [busy, start] = useTransition()
  const [reply, setReply] = useState<Msg | null>(null)
  const [editing, setEditing] = useState<Msg | null>(null)
  const [said, setSaid] = useState('')
  const scroller = useRef<HTMLDivElement>(null)
  const seen = useRef(0)
  const height = useRef<number | null>(null)
  const pending = useRef<Msg[]>([])
  const timer = useRef<number | null>(null)
  const { messages, more, state } = source.messages(conv.id, page)
  const { watch } = source
  const first = messages[0]?.id
  const last = messages.at(-1)
  const lastSeq = last?.seq ?? 0
  const muted = isMuted(conv, source.now())
  const myRead = memberOf(conv, source.me)?.lastReadSeq ?? 0
  const idle = conv.kind === 'order' && conv.orderId ? source.orderThread?.(conv.orderId)?.order.works === false : false

  useLayoutEffect(() => {
    const el = scroller.current
    if (!el) return
    if (height.current !== null) {
      el.scrollTop += el.scrollHeight - height.current
      height.current = null
    }
  }, [first])

  useEffect(() => watch(conv.id, page + 1), [watch, conv.id, page])

  useEffect(() => {
    const el = scroller.current
    const was = seen.current
    seen.current = Math.max(was, lastSeq)
    const near = !!el && el.scrollHeight - el.scrollTop - el.clientHeight < NEAR
    if (el && (!was || near)) el.scrollTop = el.scrollHeight
    if (!was || lastSeq <= was || muted) return
    pending.current.push(...messages.filter((m) => m.seq > was && m.authorId !== source.me && !m.removedAt))
    if (timer.current !== null) return
    const name = source.name
    timer.current = window.setTimeout(() => {
      timer.current = null
      const fresh = pending.current
      pending.current = []
      if (fresh.length) setSaid(announceOf(fresh, name))
    }, FOLD_MS)
  }, [lastSeq, messages, muted, source])

  useEffect(() => () => window.clearTimeout(timer.current ?? undefined), [])

  useEffect(() => {
    const mark = () => {
      if (lastSeq > myRead && document.visibilityState === 'visible' && document.hasFocus()) void source.markRead(conv.id, lastSeq)
    }
    mark()
    document.addEventListener('visibilitychange', mark)
    window.addEventListener('focus', mark)
    return () => {
      document.removeEventListener('visibilitychange', mark)
      window.removeEventListener('focus', mark)
    }
  }, [conv.id, lastSeq, myRead, source])

  const earlier = () => {
    height.current = scroller.current?.scrollHeight ?? null
    start(() => setPage((p) => p + 1))
  }
  const done = () => {
    setReply(null)
    setEditing(null)
  }
  const rows = rowsOf(messages, source.now(), zone)
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {conv.kind === 'order' ? <OrderHeader orderId={conv.orderId} /> : null}
      <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 pt-2">
        {more ? (
          <div className="grid justify-center pb-2">
            <Btn variant="ghost" size="sm" onClick={earlier} disabled={busy} why="Loading earlier messages.">
              Show earlier messages
            </Btn>
          </div>
        ) : null}
        {messages.length ? (
          <ol className="grid gap-0.5" aria-label={`Messages in ${conv.title}`} aria-busy={busy}>
            {rows.map(({ m, day, cont }) => (
              <Fragment key={m.id}>
                {day ? <li className="justify-self-center pt-2.5 pb-1.5 text-13 font-semibold text-ink2">{day}</li> : null}
                <Message
                  m={m}
                  conv={conv}
                  cont={cont}
                  zone={zone}
                  quoted={m.replyToId ? messages.find((x) => x.id === m.replyToId) : undefined}
                  onReply={(x) => {
                    setEditing(null)
                    setReply(x)
                  }}
                  onEdit={(x) => {
                    setReply(null)
                    setEditing(x)
                  }}
                />
              </Fragment>
            ))}
          </ol>
        ) : (
          <p className="px-2 py-6 text-center text-sm text-ink2">
            {state === 'loading' ? 'Loading messages…' : state === 'failed' ? 'The messages could not be loaded. Close the conversation and open it again.' : 'No messages yet. Say hello.'}
          </p>
        )}
        {last && last.authorId === source.me && !last.removedAt && !last.pending ? (
          <p className="px-2.5 pt-0.5 pb-1.5 text-right text-13 text-ink2">{seenLine(conv, last, source.me, (d) => clockIn(d, zone))}</p>
        ) : null}
      </div>
      <div role="status" className="sr-only">
        {said}
      </div>
      {idle ? (
        <p className="m-4 rounded-card bg-surface2 px-3.5 py-3 text-sm text-ink2">{chatRefusal('chat.order_work')}</p>
      ) : (
        <Composer key={editing?.id ?? 'new'} conv={conv} zone={zone} reply={reply} editing={editing} onDone={done} />
      )}
    </div>
  )
}
