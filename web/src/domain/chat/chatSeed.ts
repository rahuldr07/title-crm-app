import { useMemo } from 'react'
import { CHAT_CONVERSATIONS, CHAT_MESSAGES } from '@/data/chat'
import type { ChatSeedConversation, ChatSeedMessage, DayMark, Dept, Person } from '@/data/types'
import { useTimeclock } from '@/domain/attendance/TimeclockProvider'
import { useSession } from '@/domain/auth/SessionProvider'
import { refusal, type Saved } from '@/domain/auth/permissions'
import { currentDepts, useDepartments } from '@/domain/company/departments'
import { managerOf } from '@/domain/leave/leave'
import { allOrders, mayOpenOrder, ordersFor, useOrders } from '@/domain/orders/orders'
import { addNote, NOTE_WORK, stageWorkRefusal } from '@/domain/orders/orderWrites'
import { currentStaff, useStaff, whoName } from '@/domain/people/roster'
import { now } from '@/shared/lib/clock'
import { nextId } from '@/shared/lib/ids'
import { persistedStore } from '@/shared/lib/persisted'
import { useStore } from '@/shared/lib/store'
import { BODY_MAX, chatRefusal, firstLine, GROUP_MAX, mayEdit, mayManage, mayPost, PAGE, parseMentions, parseOrders, REACTIONS, TITLE_MAX, type Conversation, type Message } from './chat'
import { orderFact, presenceFor } from './seedFacts'
import type { ChatSource } from './source'

interface Mine {
  read?: number
  readAt?: number
  muted?: number | null
  pinned?: boolean
  hidden?: boolean
}

interface ChatState {
  convs: ChatSeedConversation[]
  messages: ChatSeedMessage[]
  mine: Record<string, Mine>
}

const store = persistedStore<ChatState>('chat', { convs: CHAT_CONVERSATIONS, messages: CHAT_MESSAGES, mine: {} })

const key = (conv: string, who: string): string => `${conv}|${who}`

const at = (min: number): Date => new Date(now().getTime() + min * 60_000)

const OWNERS_ONLY = 'Only the group’s owners can add or remove people. Ask one of them.'

const NAME_LENGTH = `A group name is 1 to ${TITLE_MAX} characters.`

const GROUPS_ONLY = 'You can leave a group only. Mute or hide this conversation instead.'

function membersOf(c: ChatSeedConversation, staff: readonly Person[], depts: readonly Dept[]): string[] {
  if (c.kind === 'announce') return staff.filter((p) => p.active).map((p) => p.id)
  if (c.kind !== 'room') return c.members
  const checks = depts.filter((d) => d.pair === c.dept).map((d) => d.n)
  return staff.filter((p) => p.active && p.dep.some((d) => d === c.dept || checks.includes(d))).map((p) => p.id)
}

function viewOf(s: ChatState, c: ChatSeedConversation, who: string, staff: readonly Person[], depts: readonly Dept[]): Conversation {
  const msgs = s.messages.filter((m) => m.conv === c.id)
  const last = msgs.reduce<ChatSeedMessage | null>((a, m) => (!a || m.seq > a.seq ? m : a), null)
  const readOf = (id: string) => s.mine[key(c.id, id)]?.read ?? msgs.reduce((r, m) => (m.by === id ? Math.max(r, m.seq) : r), c.read)
  const ids = membersOf(c, staff, depts)
  const mine = s.mine[key(c.id, who)] ?? {}
  const myRead = readOf(who)
  const other = c.kind === 'direct' ? ids.find((id) => id !== who) : undefined
  return {
    id: c.id,
    kind: c.kind,
    title: other ? whoName(other) : c.title,
    lastSeq: last?.seq ?? 0,
    lastAt: last ? at(last.min) : null,
    members: ids.map((id) => {
      const readAt = s.mine[key(c.id, id)]?.readAt
      return { id, owner: c.owners.includes(id), lastReadSeq: readOf(id), readAt: readAt ? new Date(readAt) : null }
    }),
    whoAdds: c.whoAdds,
    mentions: msgs.filter((m) => m.seq > myRead && m.by !== who && m.removed === null && (m.mentions.includes(who) || m.mentions.includes('here'))).length,
    mutedUntil: mine.muted ? new Date(mine.muted) : null,
    pinned: !!mine.pinned,
    hidden: !!mine.hidden,
    last: last ? { id: last.id, authorId: last.by, line: firstLine(last.body), removed: last.removed !== null } : null,
  }
}

const messageOf = (m: ChatSeedMessage): Message => ({
  id: m.id,
  seq: m.seq,
  conversationId: m.conv,
  authorId: m.by,
  body: m.removed === null ? m.body : '',
  mentions: m.mentions,
  orderIds: m.orders,
  replyToId: m.replyTo || undefined,
  clientId: m.clientId,
  editedAt: m.edited === null ? undefined : at(m.edited),
  removedAt: m.removed === null ? undefined : at(m.removed),
  createdAt: at(m.min),
  reactions: m.reactions,
})

const commit = (fn: (s: ChatState) => ChatState | string): Promise<string | null> => {
  const next = fn(store.get())
  if (typeof next === 'string') return Promise.resolve(next)
  store.set(next)
  return Promise.resolve(null)
}

const setMine = (s: ChatState, conv: string, who: string, patch: Mine): ChatState => ({
  ...s,
  mine: { ...s.mine, [key(conv, who)]: { ...s.mine[key(conv, who)], ...patch } },
})

const stay = (): (() => void) => () => undefined

const leadOf = (me: Person): string | undefined => managerOf(me)?.n

interface Snapshot {
  state: ChatState
  staff: Person[]
  depts: Dept[]
  orders: ReturnType<typeof allOrders>
  markOf: (id: string) => DayMark | null
}

function seedChat(me: Person, can: (k: string) => boolean, seen: Snapshot): ChatSource {
  const announce = can('chat.announce') || can('people')
  const groups = can('chat.groups.create') || can('assign') || can('people')
  const moderate = can('chat.moderate') || can('people')
  const view = (s: ChatState, id: string, staff = currentStaff(), depts = currentDepts()): Conversation | undefined => {
    const c = s.convs.find((x) => x.id === id)
    const v = c && viewOf(s, c, me.id, staff, depts)
    return v?.members.some((m) => m.id === me.id) ? v : undefined
  }
  const people = (v: Conversation) => v.members.map((m) => ({ id: m.id, name: whoName(m.id) }))
  const checked = (v: Conversation, body: string): Pick<ChatSeedMessage, 'body' | 'mentions' | 'orders'> | string => {
    const text = body.trim()
    if (!text || text.length > BODY_MAX) return chatRefusal('chat.too_long')
    const named = parseOrders(text).flatMap((id) => allOrders().filter((o) => o.id.toUpperCase() === id))
    if (named.some((o) => !mayOpenOrder(me, o))) return chatRefusal('chat.order_hidden')
    return { body: text, mentions: parseMentions(text, people(v)), orders: named.map((o) => o.id) }
  }
  const changeMessage = (id: string, messageId: string, fn: (m: ChatSeedMessage, v: Conversation) => ChatSeedMessage | string) =>
    commit((s) => {
      const v = view(s, id)
      const m = s.messages.find((x) => x.id === messageId && x.conv === id)
      if (!v || !m) return chatRefusal('chat.not_member')
      const next = fn(m, v)
      return typeof next === 'string' ? next : { ...s, messages: s.messages.map((x) => (x.id === messageId ? next : x)) }
    })
  const changeConv = (id: string, fn: (c: ChatSeedConversation, v: Conversation) => ChatSeedConversation | string) =>
    commit((s) => {
      const v = view(s, id)
      const c = s.convs.find((x) => x.id === id)
      if (!v || !c) return chatRefusal('chat.not_member')
      const next = fn(c, v)
      return typeof next === 'string' ? next : { ...s, convs: s.convs.map((x) => (x.id === id ? next : x)) }
    })
  const mine = (id: string, patch: Mine) => commit((s) => (view(s, id) ? setMine(s, id, me.id, patch) : chatRefusal('chat.not_member')))
  const created = (fn: (s: ChatState) => { s: ChatState; id: string } | string): Promise<Saved> => {
    const out = fn(store.get())
    if (typeof out === 'string') return Promise.resolve({ id: null, refused: out })
    store.set(out.s)
    return Promise.resolve({ id: out.id, refused: null })
  }
  const known = (ids: readonly string[]) => [...new Set(ids)].filter((id) => currentStaff().some((p) => p.id === id && p.active))

  const visible = (id: string) => seen.orders.find((o) => o.id.toUpperCase() === id.toUpperCase() && mayOpenOrder(me, o))
  return {
    me: me.id,
    announce,
    groups,
    lead: leadOf(me) ?? null,
    ready: true,
    now,
    watch: stay,
    conversations: () => seen.state.convs.flatMap((c) => view(seen.state, c.id, seen.staff, seen.depts) ?? []),
    messages: (id, page) => {
      const s = seen.state
      if (!view(s, id, seen.staff, seen.depts)) return { messages: [], more: false }
      const all = s.messages.filter((m) => m.conv === id).sort((a, b) => a.seq - b.seq)
      const n = (page + 1) * PAGE
      return { messages: all.slice(-n).map(messageOf), more: all.length > n }
    },
    send: (id, body, clientId, replyTo) =>
      commit((s) => {
        const v = view(s, id)
        if (!v) return chatRefusal('chat.not_member')
        if (!mayPost(v, me.id, announce)) return chatRefusal('chat.read_only')
        const dup = s.messages.find((m) => m.by === me.id && m.clientId === clientId)
        if (dup) return dup.conv === id && dup.body === body.trim() ? s : chatRefusal('chat.duplicate_mismatch')
        const parts = checked(v, body)
        if (typeof parts === 'string') return parts
        const seq = v.lastSeq + 1
        const m: ChatSeedMessage = { id: nextId('m', s.messages.map((x) => x.id)), seq, conv: id, by: me.id, min: 0, replyTo: replyTo ?? '', clientId, edited: null, removed: null, reactions: {}, ...parts }
        return setMine({ ...s, messages: [...s.messages, m] }, id, me.id, { read: seq, hidden: false })
      }),
    edit: (id, messageId, body) =>
      changeMessage(id, messageId, (m, v) => {
        if (!mayEdit(messageOf(m), me.id, now())) return chatRefusal('chat.edit_window')
        const parts = checked(v, body)
        return typeof parts === 'string' ? parts : { ...m, ...parts, edited: 0 }
      }),
    remove: (id, messageId) =>
      changeMessage(id, messageId, (m, v) => {
        if (m.by !== me.id && !(moderate && v.kind !== 'direct')) return refusal(me, 'chat.moderate', 'Removing someone else’s message') ?? chatRefusal('chat.not_member')
        return { ...m, removed: 0 }
      }),
    react: (id, messageId, emoji) =>
      changeMessage(id, messageId, (m) => {
        if (!(REACTIONS as readonly string[]).includes(emoji) || m.removed !== null) return 'Pick one of the four reactions.'
        const by = m.reactions[emoji] ?? []
        return { ...m, reactions: { ...m.reactions, [emoji]: by.includes(me.id) ? by.filter((x) => x !== me.id) : [...by, me.id] } }
      }),
    markRead: (id, seq) =>
      commit((s) => {
        const v = view(s, id)
        if (!v) return chatRefusal('chat.not_member')
        const was = v.members.find((m) => m.id === me.id)?.lastReadSeq ?? 0
        return seq > was ? setMine(s, id, me.id, { read: Math.min(seq, v.lastSeq), readAt: now().getTime() }) : s
      }),
    mute: (id, until) => mine(id, { muted: until ? until.getTime() : null }),
    pin: (id, on) => mine(id, { pinned: on }),
    hide: (id, on) => mine(id, { hidden: on }),
    createGroup: (title, members, whoAdds) =>
      created((s) => {
        if (!groups) return chatRefusal('chat.no_group_permission', leadOf(me))
        const name = title.trim()
        if (!name || name.length > TITLE_MAX) return NAME_LENGTH
        const ids = known([me.id, ...members])
        if (ids.length > GROUP_MAX) return chatRefusal('chat.group_full')
        const id = nextId('c', s.convs.map((c) => c.id))
        const c: ChatSeedConversation = { id, kind: 'group', title: name, members: ids, owners: [me.id], whoAdds, dept: '', read: 0 }
        return { s: { ...s, convs: [...s.convs, c] }, id }
      }),
    addMembers: (id, members) =>
      changeConv(id, (c, v) => {
        if (!mayManage(v, me.id)) return OWNERS_ONLY
        const ids = known([...c.members, ...members])
        return ids.length > GROUP_MAX ? chatRefusal('chat.group_full') : { ...c, members: ids }
      }),
    removeMember: (id, who) =>
      changeConv(id, (c, v) => {
        if (!mayManage(v, me.id) || who === me.id) return OWNERS_ONLY
        return { ...c, members: c.members.filter((x) => x !== who), owners: c.owners.filter((x) => x !== who) }
      }),
    leave: (id) =>
      changeConv(id, (c) => {
        if (c.kind !== 'group') return GROUPS_ONLY
        const members = c.members.filter((x) => x !== me.id)
        const owners = c.owners.filter((x) => x !== me.id)
        return { ...c, members, owners: owners.length || !members[0] ? owners : [members[0]] }
      }),
    rename: (id, title) =>
      changeConv(id, (c, v) => {
        if (!mayManage(v, me.id)) return 'Only the group’s owners can rename it. Ask one of them.'
        const name = title.trim()
        return !name || name.length > TITLE_MAX ? NAME_LENGTH : { ...c, title: name }
      }),
    openDirect: (accountId) =>
      created((s) => {
        if (accountId === me.id || !known([accountId]).length) return 'Pick someone else on the team to message.'
        const pair = [me.id, accountId]
        const had = s.convs.find((c) => c.kind === 'direct' && pair.every((p) => c.members.includes(p)))
        if (had) return { s: setMine(s, had.id, me.id, { hidden: false }), id: had.id }
        const id = nextId('c', s.convs.map((c) => c.id))
        const c: ChatSeedConversation = { id, kind: 'direct', title: '', members: pair, owners: [], whoAdds: 'owners', dept: '', read: 0 }
        return { s: { ...s, convs: [...s.convs, c] }, id }
      }),
    name: whoName,
    people: () => seen.staff.filter((p) => p.active && p.id !== me.id).map((p) => p.id),
    orders: (q) => {
      const t = q.trim().toLowerCase()
      return ordersFor(me, seen.orders)
        .map((o) => o.id)
        .filter((id) => id.toLowerCase().includes(t))
        .slice(0, 8)
    },
    order: (id) => {
      const o = visible(id)
      return o ? orderFact(o, can('orders.work') && !stageWorkRefusal(me, o.id, NOTE_WORK)) : null
    },
    presence: (id) => {
      const p = seen.staff.find((x) => x.id === id)
      return p ? presenceFor(p, now(), seen.markOf(id)) : null
    },
    saveToNotes: (id, messageId, orderId) => {
      const s = seen.state
      const m = view(s, id, seen.staff, seen.depts) && s.messages.find((x) => x.id === messageId && x.conv === id && x.removed === null)
      if (!m) return Promise.resolve(chatRefusal('chat.not_member'))
      if (!visible(orderId)) return Promise.resolve(chatRefusal('chat.order_hidden'))
      return Promise.resolve(addNote(me, orderId, `From chat, ${whoName(m.by)}: ${m.body}`))
    },
  }
}

export function useSeedChat(): ChatSource {
  const { me, can } = useSession()
  const state = useStore(store)
  const staff = useStaff()
  const depts = useDepartments()
  const orders = useOrders()
  const { markOf } = useTimeclock()
  return useMemo(() => seedChat(me, can, { state, staff, depts, orders, markOf }), [state, staff, depts, orders, markOf, me, can])
}
