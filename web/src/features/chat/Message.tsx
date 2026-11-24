import { useState } from 'react'
import { chatRefusal, clockIn, firstLine, mayEdit, REACTIONS, type Conversation, type Message as Msg, type Zone } from '@/domain/chat/chat'
import { useChatSource } from '@/domain/chat/source'
import { cn } from '@/shared/lib/cn'
import { initials } from '@/shared/lib/format'
import { Refusal } from '@/shared/lib/refusal'
import { Btn, Pill } from '@/shared/ui/Button'
import { useConfirm } from '@/shared/ui/Confirm'
import { CopyButton } from '@/shared/ui/CopyButton'
import { RowActions, type RowAction } from '@/shared/ui/RowActions'
import { useUi } from '@/shared/ui/UiProvider'
import { linesOf, orderIdOf, type Line } from './chatText'
import { OrderCard, OrderChip } from './OrderCard'

const SAY: Record<string, string> = { '👍': 'thumbs up', '✅': 'done', '👀': 'looking', '🙏': 'thanks' }

function Text({ lines, mine, bubble, chip }: { lines: Line[]; mine: string; bubble: boolean; chip: (token: string) => string | null }) {
  const parts = (l: Line) =>
    l.tokens.map((t, i) => {
      if (t.k === 'bold') return <strong key={i} className="font-semibold">{t.t}</strong>
      if (t.k === 'mention') return <span key={i} className={cn('font-semibold', t.t === mine ? 'text-warning-text' : bubble ? 'text-foreground' : 'text-accent-text')}>{t.t}</span>
      if (t.k === 'order') {
        const id = chip(t.t)
        return id ? <OrderChip key={i} id={id} /> : t.t
      }
      if (t.k === 'link')
        return (
          <span key={i} className="break-all">
            {t.t} <CopyButton value={t.t} what="link" />
          </span>
        )
      return t.t
    })
  const bullets = lines.some((l) => l.bullet)
  if (!bullets) return <>{lines.map((l, i) => <span key={i} className="block min-h-[1lh]">{parts(l)}</span>)}</>
  return (
    <>
      {lines.map((l, i) =>
        l.bullet ? (
          <ul key={i} className="list-disc pl-5">
            <li>{parts(l)}</li>
          </ul>
        ) : (
          <span key={i} className="block min-h-[1lh]">{parts(l)}</span>
        ),
      )}
    </>
  )
}

export function Message({ m, conv, cont, zone, quoted, onReply, onEdit }: { m: Msg; conv: Conversation; cont: boolean; zone: Zone; quoted: Msg | undefined; onReply: (m: Msg) => void; onEdit: (m: Msg) => void }) {
  const source = useChatSource()
  const ask = useConfirm()
  const { toast } = useUi()
  const [said, setSaid] = useState<string | null>(null)
  const mine = m.authorId === source.me
  const who = source.name(m.authorId)
  const when = clockIn(m.createdAt, zone)
  const names = conv.members.map((p) => source.name(p.id))
  const visible = m.removedAt ? [] : m.orderIds.flatMap((id) => source.order(id) ?? [])
  const card = visible[0]
  const chip = (token: string) => visible.find((o) => o.id.toUpperCase() === orderIdOf(token))?.id ?? null
  const named = m.mentions.includes(source.me) && !mine
  const run = (write: Promise<string | null>) => void write.then(setSaid)
  const actions: RowAction[] = [
    { label: 'Reply', onSelect: () => onReply(m) },
    ...(mine
      ? [
          { label: 'Edit', refused: mayEdit(m, source.me, source.now()) ? null : chatRefusal('chat.edit_window'), onSelect: () => onEdit(m) },
          {
            label: 'Remove',
            danger: true,
            onSelect: () =>
              ask({
                intent: 'loss',
                title: 'Remove this message?',
                body: 'Everyone in the conversation will see “Message removed” in its place.',
                confirm: 'Remove',
                cancel: 'Keep it',
                onConfirm: async () => {
                  const r = await source.remove(conv.id, m.id)
                  if (r) throw new Refusal(r)
                },
              }),
          },
        ]
      : []),
    ...(source.notes
      ? visible.map(({ id: o }) => ({
          label: `Save to ${o} notes`,
          onSelect: () =>
            void source.saveToNotes(conv.id, m.id, o).then((r) => {
              setSaid(r)
              if (!r) toast({ title: 'Saved to the order’s notes', rec: o })
            }),
        }))
      : []),
    ...REACTIONS.map((e) => ({ label: `${e} React with ${SAY[e] ?? e}`, group: 'React', onSelect: () => run(source.react(conv.id, m.id, e)) })),
  ]
  return (
    <li className={cn('group relative grid grid-cols-[2rem_minmax(0,1fr)_auto] gap-x-3 rounded-card px-2.5 py-2', cont && 'pt-0', named && 'bg-warning-soft')} data-message={m.id}>
      {cont ? <span aria-hidden /> : <span className="tf-avatar tf-avatar--sm tf-avatar--brand" aria-hidden>{initials(who)}</span>}
      <div className="min-w-0">
        {cont ? (
          <span className="sr-only">{`${who}, ${when}`}</span>
        ) : (
          <div className="flex flex-wrap items-baseline gap-2">
            <b className="text-15 font-semibold">{mine ? 'You' : who}</b>
            <span className="text-13 text-ink2 tabular-nums">{when}</span>
          </div>
        )}
        {quoted ? (
          <div className="my-0.5 border-l-2 border-control pl-2.5 text-13 text-ink2">
            Replying to {source.name(quoted.authorId)}: {quoted.removedAt ? 'Message removed' : firstLine(quoted.body)}
          </div>
        ) : null}
        {m.removedAt ? (
          <p className="text-15 text-ink2">Message removed</p>
        ) : (
          <div className={cn('text-15 [overflow-wrap:anywhere] whitespace-pre-wrap', mine && 'inline-block rounded-ctl bg-accent-soft px-3 py-2')}>
            <Text lines={linesOf(m.body, names)} mine={`@${source.name(source.me)}`} bubble={mine} chip={chip} />
            {m.editedAt ? <span className="ml-1.5 text-13 text-ink2">edited</span> : null}
          </div>
        )}
        {card ? <OrderCard order={card} /> : null}
        {m.removedAt ? null : (
          <div className="mt-1.5 flex flex-wrap gap-1.5 empty:hidden">
            {REACTIONS.filter((e) => m.reactions[e]?.length).map((e) => {
              const by = m.reactions[e] ?? []
              return (
                <Pill
                  key={e}
                  on={by.includes(source.me)}
                  className="h-7 min-h-7 px-2.5 text-13 before:hidden"
                  aria-label={`${SAY[e] ?? e}, ${by.length}: ${by.map(source.name).join(', ')}`}
                  onClick={() => run(source.react(conv.id, m.id, e))}
                >
                  {`${e} ${by.length}`}
                </Pill>
              )
            })}
          </div>
        )}
        {said ? (
          <p role="alert" className="mt-1.5 text-13 text-danger-text">
            {said}
          </p>
        ) : null}
        {m.pending?.failed ? (
          <div className="mt-1.5 flex flex-wrap items-center gap-2">
            <p role="alert" className="text-13 text-danger-text">
              {m.pending.failed}
            </p>
            <Btn variant="outline" size="sm" onClick={() => run(source.send(conv.id, m.body, m.clientId, m.replyToId))}>
              Retry
            </Btn>
          </div>
        ) : m.pending ? (
          <p className="mt-1 text-13 text-ink2">Sending…</p>
        ) : null}
      </div>
      <div className="self-start">{m.removedAt || m.pending ? null : <RowActions name={`message from ${who} at ${when}`} actions={actions} />}</div>
    </li>
  )
}
