import { useMemo } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useSession } from '@/domain/auth/SessionProvider'
import { allOrders } from '@/domain/orders/orders'
import { etWall } from '@/domain/orders/orders.map'
import { wallNow } from '@/shared/lib/clock'
import { AppError } from '@/shared/lib/errors'
import { useStore } from '@/shared/lib/store'
import { createWriteQueue } from '@/shared/lib/writeQueue'
import * as api from './chat.api'
import { BODY_MAX, chatRefusal, firstLine, FOREVER, type ChatCode, type Conversation } from './chat'
import { broken, drop, expect, K, loadMembers, loadOrder, loadSeen, reading, setList, tick, want, watch, type Convs, type Live } from './chatCache'
import { convOf, heldSeq, messageOf, mergeRows, orderOf, presenceOf, rowsOf, upsertConvs, type Row, type Seen, type Thread } from './chat.map'
import { ORDER_START, type ChatSource } from './source'

const CODES = new Set(['chat.not_member', 'chat.read_only', 'chat.edit_window', 'chat.too_long', 'chat.group_full', 'chat.order_hidden', 'chat.no_group_permission', 'chat.too_fast', 'chat.duplicate_mismatch', 'chat.order_work'])

const sends = createWriteQueue()
const writes = createWriteQueue()

const reason = (e: unknown): string => {
  if (!(e instanceof AppError)) return 'The server could not be reached. Check the connection, then try again.'
  return e.code && CODES.has(e.code) ? chatRefusal(e.code as ChatCode) : e.message
}

function serverChat(l: Live, myName: string, on: boolean, can: (k: string) => boolean): ChatSource {
  const k = K(l.key)
  const data = l.qc.getQueryData<Convs>(k.convs)
  const people = l.qc.getQueryData<api.WirePerson[]>(k.people) ?? []
  const groups = l.qc.getQueryCache().findAll({ queryKey: [...l.key, 'members'] })
  const threads = l.qc.getQueryCache().findAll({ queryKey: [...l.key, 'msgs'] })
  let names: Map<string, string> | null = null
  const nameOf = (id: string) => {
    if (!names) {
      names = new Map([[l.me, myName]])
      for (const c of data?.list ?? []) if (c.last_message?.author_name) names.set(c.last_message.author_id, c.last_message.author_name)
      for (const p of [...people, ...groups.flatMap((q) => (q.state.data as api.WirePerson[] | undefined) ?? [])]) names.set(p.account_id, p.name)
    }
    return names.get(id) ?? 'Someone who has left'
  }
  const cardOf = (id: string) =>
    threads.flatMap((q) => rowsOf(q.state.data as Thread | undefined).flatMap((r) => r.orders)).find((o) => o.number.toUpperCase() === id.toUpperCase())
  const thread = (id: string) => l.qc.getQueryData<Thread>(k.msgs(id))
  let convs: Conversation[] | null = null
  const put = (id: string, rows: readonly Row[]) => l.qc.setQueryData<Thread>(k.msgs(id), (t) => t && mergeRows(t, rows, null))
  const upsert = (w: api.WireConv) => setList(l, (list) => upsertConvs(list, [w]))
  const conv = (work: () => Promise<api.WireConv>, then?: (w: api.WireConv) => void) =>
    writes.run(work).then(
      (w) => {
        upsert(w)
        then?.(w)
        return null
      },
      (e: unknown) => reason(e),
    )
  const message = (id: string, work: () => Promise<api.WireMessage>) =>
    writes.run(work).then(
      (r) => {
        put(id, [r])
        return null
      },
      (e: unknown) => reason(e),
    )
  const sent = (id: string, r: api.WireMessage) => {
    put(id, [r])
    const last = { id: r.id, seq: r.seq, author_id: l.me, author_name: myName, line: firstLine(r.body), removed: false, created_at: r.created_at }
    setList(l, (list) =>
      list.map((c) =>
        c.id === id && r.seq > c.last_seq ? { ...c, last_seq: r.seq, last_read_seq: r.seq, unread: 0, last_message_at: r.created_at, last_message: last, hidden: false } : c,
      ),
    )
    void loadSeen(l, id, true)
  }
  const created = (work: () => Promise<api.WireConv>) =>
    writes.run(work).then(
      (w) => {
        upsert(w)
        return { id: w.id, refused: null }
      },
      (e: unknown) => ({ id: null, refused: reason(e) }),
    )
  const text = (body: string) => {
    const t = body.trim()
    return !t || t.length > BODY_MAX ? null : t
  }
  const send: ChatSource['send'] = (id, body, clientId, replyTo) => {
    const t = text(body)
    if (!t) return Promise.resolve(chatRefusal('chat.too_long'))
    if (id.startsWith(ORDER_START))
      return writes
        .run(() => api.openOrderThread(id.slice(ORDER_START.length)))
        .then((w) => {
          upsert(w)
          return sends.run(() => api.sendMessage(w.id, t, clientId, null)).then((r) => {
            sent(w.id, r)
            l.qc.setQueryData<api.WireOrderThread>(k.order(id.slice(ORDER_START.length)), (o) => o && { ...o, conversation_id: w.id })
            return null
          })
        })
        .catch((e: unknown) => reason(e))
    const rows = rowsOf(thread(id))
    const had = rows.find((r) => r.pending && r.client_id === clientId)
    const reply = had ? had.reply_to_seq : replyTo ? (rows.find((r) => r.id === replyTo && !r.pending)?.seq ?? null) : null
    const row: Row = {
      id: clientId,
      seq: heldSeq(thread(id)),
      conversation_id: id,
      author_id: l.me,
      body: t,
      mentions: [],
      orders: [],
      reply_to_seq: reply,
      client_id: clientId,
      edited_at: null,
      removed_at: null,
      created_at: wallNow().toISOString(),
      reactions: {},
      pending: { failed: null },
    }
    put(id, [row])
    expect(id)
    void sends.run(() => api.sendMessage(id, t, clientId, reply)).then(
      (r) => sent(id, r),
      (e: unknown) => {
        expect(id, -1)
        put(id, [{ ...row, pending: { failed: reason(e) } }])
      },
    )
    return Promise.resolve(null)
  }
  return {
    me: l.me,
    ready: !!data || !on,
    now: () => etWall(wallNow().toISOString()),
    announce: can('chat.announce'),
    groups: can('chat.groups.create'),
    lead: null,
    watch,
    conversations: () =>
      (convs ??= (data?.list ?? []).map((w) =>
        convOf(w, l.me, l.qc.getQueryData<api.WirePerson[]>(k.members(w.id))?.map((p) => p.account_id), l.qc.getQueryData<Seen>(k.seen(w.id))),
      )),
    messages: (id, page) => {
      const t = thread(id)
      if (!t) return { messages: [], more: false, state: broken.has(id) ? 'failed' : 'loading' }
      const all = rowsOf(t)
      const ids = new Map(all.flatMap((r) => (r.pending ? [] : [[r.seq, r.id] as const])))
      const shown = rowsOf({ ...t, pages: t.pages.slice(0, page + 1) })
      return { messages: shown.map((r) => messageOf(r, (s) => ids.get(s))), more: t.pages.length > page + 1 || !!t.pages.at(-1)?.more }
    },
    send,
    edit: (id, messageId, body) => {
      const t = text(body)
      return t ? message(id, () => api.changeMessage(messageId, t)) : Promise.resolve(chatRefusal('chat.too_long'))
    },
    remove: (id, messageId) => message(id, () => api.removeMessage(messageId)),
    react: (id, messageId, emoji) => {
      const on = !rowsOf(thread(id)).find((r) => r.id === messageId)?.reactions[emoji]?.includes(l.me)
      return message(id, () => api.react(messageId, emoji, on))
    },
    markRead: (id, seq) => {
      if ((reading.get(id) ?? 0) >= seq) return Promise.resolve(null)
      reading.set(id, seq)
      return conv(() => api.markRead(id, seq)).finally(() => {
        if (reading.get(id) === seq) reading.delete(id)
      })
    },
    mute: (id, until) => {
      const minutes = until ? Math.min(43_200, Math.max(1, Math.ceil((until.getTime() - etWall(wallNow().toISOString()).getTime()) / 60_000))) : 0
      return conv(() => api.mute(id, !until ? 'off' : until.getTime() >= FOREVER.getTime() ? 'forever' : minutes))
    },
    pin: (id, on) => conv(() => api.flag(id, 'pin', on)),
    hide: (id, on) => conv(() => api.flag(id, 'hide', on)),
    createGroup: (title, members, whoAdds) => created(() => api.createGroup(title.trim(), members, whoAdds)),
    addMembers: (id, members) => conv(() => api.addMembers(id, members), () => void loadMembers(l, id, true)),
    removeMember: (id, who) => conv(() => api.removeMember(id, who), () => void loadMembers(l, id, true)),
    leave: (id) =>
      writes.run(() => api.leave(id)).then(
        () => {
          setList(l, (list) => list.filter((c) => c.id !== id))
          drop(l, [id])
          return null
        },
        (e: unknown) => reason(e),
      ),
    rename: (id, title) => conv(() => api.rename(id, title.trim())),
    openDirect: (accountId) => created(() => api.openDirect(accountId)),
    name: nameOf,
    people: () => people.map((p) => p.account_id),
    orders: (q) => {
      const t = q.trim().toLowerCase()
      return allOrders()
        .map((o) => o.id)
        .filter((id) => id.toLowerCase().includes(t))
        .slice(0, 8)
    },
    order: (id) => {
      const c = cardOf(id)
      return c ? orderOf(c) : null
    },
    presence: (id) => {
      const w = l.qc.getQueryData<Record<string, api.WirePresence>>(k.presence)?.[id]
      if (!w) want(l, id)
      return w ? presenceOf(w) : null
    },
    orderThread: (orderId) => {
      const w = loadOrder(l, orderId)
      const c = w && data?.list.find((x) => x.id === w.conversation_id)
      return w ? { id: w.conversation_id, count: Math.max(w.messages, c?.last_seq ?? 0), member: !!c, order: orderOf(w.card) } : null
    },
    saveToNotes: (_id, messageId, orderId) => {
      const c = cardOf(orderId)
      if (!c) return Promise.resolve(chatRefusal('chat.order_hidden'))
      return writes.run(() => api.saveToNote(messageId, c.id)).then(
        () => null,
        (e: unknown) => reason(e),
      )
    },
  }
}

export function useServerChat(): ChatSource | null {
  const { account, can } = useSession()
  const qc = useQueryClient()
  const v = useStore(tick)
  const acct = account?.account_id
  const tenant = account?.tenant_id
  const name = account?.name ?? ''
  const on = !!account?.capabilities.includes('chat.use')
  return useMemo(() => (acct && tenant && v >= 0 ? serverChat({ qc, key: ['chat', acct, tenant], me: acct }, name, on, can) : null), [qc, acct, tenant, name, on, can, v])
}
