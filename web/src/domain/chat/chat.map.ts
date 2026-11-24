import type { InfiniteData } from '@tanstack/react-query'
import { etWall } from '@/domain/orders/orders.map'
import type { WireCard, WireConv, WireMessage, WirePage, WirePresence } from './chat.api'
import { FOREVER, PAGE, type Conversation, type Message, type Presence } from './chat'
import type { ChatOrder } from './source'

export type Row = WireMessage & { pending?: { failed: string | null } | undefined }

export type Thread = InfiniteData<{ messages: Row[]; more: boolean }, number | null>

export interface Seen {
  seq: number
  ids: readonly string[]
}

const when = (s: string | null): Date | undefined => (s ? etWall(s) : undefined)

export function convOf(w: WireConv, me: string, people: readonly string[] | undefined, seen: Seen | undefined): Conversation {
  const ids = people ?? (w.direct_with ? [me, w.direct_with] : [me])
  return {
    id: w.id,
    kind: w.kind,
    title: w.title,
    orderId: w.order_id,
    lastSeq: w.last_seq,
    lastAt: when(w.last_message_at) ?? null,
    members: [...new Set([me, ...ids])].map((id) => ({
      id,
      owner: id === me && w.role === 'owner',
      lastReadSeq: id === me ? w.last_read_seq : seen?.ids.includes(id) ? seen.seq : 0,
      readAt: null,
    })),
    whoAdds: w.who_adds,
    mentions: w.mentions,
    mutedUntil: w.muted ? (when(w.muted_until) ?? FOREVER) : null,
    pinned: w.pinned,
    hidden: w.hidden,
    last: w.last_message ? { id: w.last_message.id, authorId: w.last_message.author_id, line: w.last_message.line, removed: w.last_message.removed } : null,
  }
}

export function messageOf(r: Row, idOfSeq: (seq: number) => string | undefined): Message {
  return {
    id: r.id,
    seq: r.seq,
    conversationId: r.conversation_id,
    authorId: r.author_id,
    body: r.body,
    mentions: r.mentions,
    orderIds: r.orders.map((o) => o.number),
    replyToId: r.reply_to_seq === null ? undefined : (idOfSeq(r.reply_to_seq) ?? `#${r.reply_to_seq}`),
    clientId: r.client_id,
    editedAt: when(r.edited_at),
    removedAt: when(r.removed_at),
    createdAt: etWall(r.created_at),
    reactions: r.reactions,
    pending: r.pending,
  }
}

export const orderOf = (c: WireCard): ChatOrder => ({
  id: c.number,
  client: c.client,
  address: c.address,
  status: c.status,
  holder: c.holder,
  due: etWall(c.due_at),
  sent: when(c.delivered_at) ?? null,
  works: c.works,
})

export function presenceOf(w: WirePresence): Presence {
  if (w.state === 'leave' && w.until) {
    const [y = 0, m = 1, d = 1] = w.until.split('-').map(Number)
    return { kind: 'leave', until: new Date(y, m - 1, d) }
  }
  if ((w.state === 'in' || w.state === 'break') && w.since) return { kind: w.state, since: etWall(w.since) }
  if (w.state === 'working') return { kind: 'working', order: w.order, stage: w.stage ?? '' }
  return { kind: 'off', back: when(w.back) ?? null }
}

export const threadOf = (page: WirePage, pending: readonly Row[] = []): Thread => ({ pages: [{ messages: [...page.messages, ...pending], more: page.more }], pageParams: [null] })

export const rowsOf = (t: Thread | undefined): Row[] => (t ? t.pages.toReversed().flatMap((p) => p.messages) : [])

export const heldSeq = (t: Thread | undefined): number => rowsOf(t).reduce((n, r) => (r.pending ? n : Math.max(n, r.seq)), 0)

export const same = (a: Row, b: Row): boolean => a.id === b.id || a.client_id === b.client_id

export function mergeRows(t: Thread, rows: readonly Row[], held: number | null): Thread {
  const fresh = held === null ? [] : rows.filter((r) => r.seq > held)
  const gap = held !== null && fresh.length > 0 && Math.min(...fresh.map((r) => r.seq)) > held + 1
  if (gap) {
    const latest = rows.slice(-PAGE)
    return threadOf({ messages: latest, more: (latest[0]?.seq ?? 1) > 1 }, rowsOf(t).filter((r) => r.pending && !rows.some((x) => same(x, r))))
  }
  const extra = rows.filter((r) => (held === null || r.seq > held) && !t.pages.some((p) => p.messages.some((x) => same(x, r))))
  const pages = t.pages.map((p, i) => {
    const kept = p.messages.map((x) => rows.find((r) => same(x, r)) ?? x)
    return i === 0 ? { ...p, messages: [...kept, ...extra].sort((a, b) => Number(!!a.pending) - Number(!!b.pending) || a.seq - b.seq) } : { ...p, messages: kept }
  })
  return { ...t, pages }
}

export function upsertConvs(list: readonly WireConv[], rows: readonly WireConv[], gone: readonly string[] = []): WireConv[] {
  const next = list.filter((c) => !gone.includes(c.id) && !rows.some((r) => r.id === c.id))
  return [...next, ...rows.filter((r) => !gone.includes(r.id))]
}
