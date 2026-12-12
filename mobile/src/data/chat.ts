import * as roster from './roster'
import type { ChatKind, ChatMessage, ChatPage, ChatPerson, Conversation, Me, Mute, Order, OrderCard, OrderThread, Presence, Reaction, Seen } from './types'

type Who = string
type Line = { by: Who; ago: number; body: string; reply?: number; reactions?: Partial<Record<Reaction, Who[]>>; edited?: boolean; removed?: boolean }
type Seed = { id: string; kind: ChatKind; title?: string; partner?: Who[]; members?: Who[]; owners?: Who[]; order?: string; pinned?: boolean; muted?: boolean; unreadFrom?: number; lines: Line[] }

const MIN = 60_000
const HOUR = 60 * MIN
const DAY = 24 * HOUR

const SEEDS: Seed[] = [
  {
    id: 'c-lead',
    kind: 'direct',
    partner: ['arjun', 'rahul'],
    pinned: true,
    unreadFrom: 4,
    lines: [
      { by: 'them', ago: 95 * MIN, body: 'Morning! #NST-2026-0242 is a rush and already past due. Can you take it before the Magnolia one?' },
      { by: 'me', ago: 90 * MIN, body: 'On it. The county site was slow, but I have the chain of title now.' },
      { by: 'them', ago: 88 * MIN, body: 'Great, ping me when it reaches QC', reactions: { '🙏': ['me'] } },
      { by: 'me', ago: 12 * MIN, body: 'Moved it to QC. Kiran has it now.', reactions: { '✅': ['them'] } },
      { by: 'them', ago: 4 * MIN, body: 'Perfect, thanks. Can you also look at #CLR-2026-0243? QC sent it back for the 2019 release.' },
    ],
  },
  {
    id: 'c-qc',
    kind: 'direct',
    partner: ['kiran', 'priya'],
    unreadFrom: 3,
    lines: [
      { by: 'them', ago: 200 * MIN, body: 'The 2019 mortgage release is missing on #CLR-2026-0243. Can you add it with the chain?' },
      { by: 'me', ago: 190 * MIN, body: 'Found it. Recorded in Book 512, page 88. Adding it now.', reactions: { '👍': ['them'] } },
      { by: 'me', ago: 188 * MIN, body: 'Should I attach the recorded copy too?', edited: true },
      { by: 'them', ago: 30 * MIN, body: 'Yes please. Also the Hillsborough tax status is out of date, so pull the 2026 bill.', reply: 2 },
      { by: 'them', ago: 29 * MIN, body: 'No rush, end of shift is fine.' },
    ],
  },
  {
    id: 'c-hr',
    kind: 'direct',
    partner: ['lakshmi', 'meena'],
    lines: [
      { by: 'them', ago: 26 * HOUR, body: 'Hi! Your leave for 24 Dec is approved. Enjoy the holiday.' },
      { by: 'me', ago: 25 * HOUR, body: 'Thank you so much!', reactions: { '👍': ['them'] } },
    ],
  },
  {
    id: 'c-search',
    kind: 'room',
    title: 'Search',
    members: ['arjun', 'kiran', 'anil', 'fatima', 'rohit', 'priya'],
    owners: ['arjun'],
    pinned: true,
    unreadFrom: 5,
    lines: [
      { by: 'arjun', ago: 5 * HOUR, body: 'Reminder: the Chatham County recorder moves to its new portal today. Expect slow searches until noon.' },
      { by: 'anil', ago: 4.6 * HOUR, body: 'Thanks. Is the old login still working?' },
      { by: 'arjun', ago: 4.5 * HOUR, body: 'Yes, until Friday.', reply: 1 },
      { by: 'rohit', ago: 50 * MIN, body: 'Who has the Plano order #DLX-2026-0252? It shows late.' },
      { by: 'kiran', ago: 45 * MIN, body: "That's mine in QC. Sending it back in 10 minutes.", reply: 3, reactions: { '👍': ['rohit', 'arjun'] } },
      { by: 'arjun', ago: 20 * MIN, body: '@here quick one: please punch your breaks properly. Payroll reads them this week.' },
      { by: 'anil', ago: 8 * MIN, body: 'Noted' },
    ],
  },
  {
    id: 'c-typing',
    kind: 'room',
    title: 'Typing',
    members: ['divya', 'sanjay', 'meena', 'vikram', 'arjun'],
    owners: ['arjun'],
    muted: true,
    lines: [
      { by: 'meena', ago: 3 * HOUR, body: '#FKT-2026-0245 looks good. Passing it to delivery after this pass.' },
      { by: 'divya', ago: 2.8 * HOUR, body: 'Thanks Meena!', reactions: { '🙏': ['meena'] } },
      { by: 'sanjay', ago: 1 * HOUR, body: 'Working from home today. Ping me here if something needs delivery.' },
    ],
  },
  {
    id: 'c-weekend',
    kind: 'group',
    title: 'Weekend cover',
    members: ['arjun', 'priya', 'divya', 'sanjay', 'kiran'],
    owners: ['arjun'],
    unreadFrom: 4,
    lines: [
      { by: 'arjun', ago: 22 * HOUR, body: 'Who can cover Saturday 20 Dec? We have **14 orders** due Monday morning.' },
      { by: 'divya', ago: 21.5 * HOUR, body: 'I can do the morning.' },
      { by: 'sanjay', ago: 21 * HOUR, body: "I'll take the afternoon.", reactions: { '✅': ['arjun'] } },
      { by: 'priya', ago: 20 * HOUR, body: 'Count me in for the morning too.', reactions: { '✅': ['arjun'], '🙏': ['divya'] } },
      { by: 'arjun', ago: 2 * HOUR, body: 'Thanks all. @Priya Raman can you lead the morning shift?' },
    ],
  },
  {
    id: 'c-news',
    kind: 'announce',
    title: 'Announcements',
    members: roster.SEEDS.map((s) => s.key),
    owners: ['rahul', 'lakshmi'],
    unreadFrom: 2,
    lines: [
      { by: 'rahul', ago: 50 * HOUR, body: 'The office is closed on 25 Dec. Orders due that day move to the 26th, and clients have been told.' },
      { by: 'lakshmi', ago: 27 * HOUR, body: 'November payslips are ready in the app under My pay.', reactions: { '🙏': ['priya', 'kiran', 'divya', 'anil'] } },
      { by: 'lakshmi', ago: 3 * HOUR, body: '**Holiday party** on Friday 19 Dec at 6 PM on the 4th floor. Families are welcome!', reactions: { '👀': ['sanjay', 'meena'] } },
    ],
  },
  {
    id: 'c-o3',
    kind: 'order',
    order: 'o3',
    members: ['arjun', 'priya', 'kiran'],
    lines: [
      { by: 'arjun', ago: 100 * MIN, body: 'The client called. They need this by 11 AM their time.' },
      { by: 'priya', ago: 70 * MIN, body: 'Searching now. Two open mortgages so far.' },
      { by: 'kiran', ago: 10 * MIN, body: 'Ready for it whenever you are.' },
    ],
  },
]

type Conv = {
  id: string
  kind: ChatKind
  title: string
  orderId: string | null
  directWith: string | null
  members: string[]
  owners: string[]
  read: Record<string, number>
  messages: ChatMessage[]
  pinned: boolean
  hidden: boolean
  mutedUntil: string | null
  muted: boolean
}

type Deps = { me: () => Me | null; orders: () => Order[]; note: (orderId: string, body: string) => void }

const acc = roster.accountOf
const nameOf = (account: string) => roster.seedByAccount(account)?.name ?? 'Someone'
const firstLine = (body: string) => body.split('\n')[0]!.replace(/\*\*/g, '')
const wait = (ms = 180) => new Promise((r) => setTimeout(r, ms))

const PRESENCE: Record<string, Pick<Presence, 'state' | 'sentence'>> = {
  in: { state: 'in', sentence: 'Checked in' },
  late: { state: 'in', sentence: 'Checked in, came in late' },
  home: { state: 'in', sentence: 'Working from home' },
  leave: { state: 'leave', sentence: 'On leave today' },
  left: { state: 'off', sentence: 'Checked out for the day' },
  notIn: { state: 'off', sentence: 'Not in yet' },
  off: { state: 'off', sentence: 'Off today' },
}

export function makeChat({ me, orders, note }: Deps) {
  let built: string | null = null
  let convs: Conv[] = []
  let made = 0

  const self = () => me()?.account_id ?? acc('priya')

  const numberIds = () => new Map(orders().map((o) => [o.number.toUpperCase(), o.id]))

  const cardOf = (o: Order): OrderCard => ({
    id: o.id,
    number: o.number,
    client: o.client_name,
    address: `${o.property_street}, ${o.property_city}`,
    status: o.status,
    holder: o.holder_name ?? null,
    due_at: o.due_at,
    delivered_at: o.delivered_at,
    works: o.holder_name === me()?.name || !!me()?.capabilities.includes('orders.view.all'),
  })

  const parse = (body: string, members: string[]) => {
    const ids = numberIds()
    const found = [...body.matchAll(/#([A-Za-z]{2,4}-\d{4}-\d{3,5})/g)].map((m) => ids.get(m[1]!.toUpperCase())).filter((x): x is string => !!x)
    const cards = [...new Set(found)].flatMap((id) => {
      const o = orders().find((x) => x.id === id)
      return o ? [cardOf(o)] : []
    })
    const here = /@here\b/.test(body)
    const named = members.filter((a) => {
      const n = nameOf(a)
      return body.includes(`@${n}`) || body.includes(`@${n.split(' ')[0]}`)
    })
    return { cards, mentions: here ? ['here', ...members] : named }
  }

  function build() {
    const mine = self()
    const key = mine.replace(/^acc-/, '')
    const now = Date.now()
    convs = SEEDS.flatMap((s): Conv[] => {
      const partner = s.partner?.find((p) => p !== key)
      if (s.partner && !partner) return []
      const resolve = (w: Who) => (w === 'me' ? mine : w === 'them' ? acc(partner!) : acc(w))
      const members = [...new Set([mine, ...(s.partner ? [acc(partner!)] : (s.members ?? []).map(acc))])]
      const order = s.order ? orders().find((o) => o.id === s.order) : undefined
      const id = s.id
      const messages: ChatMessage[] = []
      s.lines.forEach((l, i) => {
        const body = l.removed ? '' : l.body
        const p = parse(body, members)
        const created = new Date(now - l.ago).toISOString()
        messages.push({
          id: `${id}-m${i + 1}`,
          seq: i + 1,
          conversation_id: id,
          author_id: resolve(l.by),
          body,
          mentions: p.mentions,
          orders: p.cards,
          reply_to_seq: l.reply ?? null,
          client_id: `seed-${id}-${i}`,
          edited_at: l.edited ? new Date(now - l.ago + 2 * MIN).toISOString() : null,
          removed_at: l.removed ? created : null,
          created_at: created,
          reactions: Object.fromEntries(Object.entries(l.reactions ?? {}).map(([e, by]) => [e, (by ?? []).map(resolve)])),
        })
      })
      const last = messages.length
      const read: Record<string, number> = {}
      members.forEach((m, i) => {
        read[m] = m === mine ? (s.unreadFrom ? s.unreadFrom - 1 : last) : s.kind === 'direct' || i % 2 === 0 ? last : Math.max(0, last - 1)
      })
      const lastAuthor = messages[last - 1]?.author_id
      if (lastAuthor === mine) read[mine] = last
      return [
        {
          id,
          kind: s.kind,
          title: s.title ?? (partner ? nameOf(acc(partner)) : order ? order.number : 'Conversation'),
          orderId: order?.id ?? null,
          directWith: partner ? acc(partner) : null,
          members,
          owners: (s.owners ?? []).map(acc),
          read,
          messages,
          pinned: !!s.pinned,
          hidden: false,
          muted: !!s.muted,
          mutedUntil: null,
        },
      ]
    })
    built = mine
  }

  const all = () => {
    if (built !== self()) build()
    return convs
  }

  const find = (id: string) => {
    const c = all().find((x) => x.id === id)
    if (!c) throw new Error('This conversation is no longer here.')
    return c
  }

  const findMessage = (messageId: string) => {
    for (const c of all()) {
      const m = c.messages.find((x) => x.id === messageId)
      if (m) return { c, m }
    }
    throw new Error('This message is no longer here.')
  }

  const out = (c: Conv): Conversation => {
    const mine = self()
    const lastRead = c.read[mine] ?? 0
    const fresh = c.messages.filter((m) => m.seq > lastRead && m.author_id !== mine && !m.removed_at)
    const last = c.messages[c.messages.length - 1]
    return {
      id: c.id,
      kind: c.kind,
      title: c.title,
      department_id: c.kind === 'room' ? `d-${c.title.toLowerCase()}` : null,
      order_id: c.orderId,
      direct_with: c.directWith,
      who_adds: 'owners',
      role: c.owners.includes(mine) ? 'owner' : c.kind === 'direct' ? null : 'member',
      member_count: c.members.length,
      last_seq: last?.seq ?? 0,
      last_message_at: last?.created_at ?? null,
      last_read_seq: lastRead,
      unread: fresh.length,
      mentions: fresh.filter((m) => m.mentions.includes(mine)).length,
      muted: c.muted,
      muted_until: c.mutedUntil,
      pinned: c.pinned,
      hidden: c.hidden,
      last_message: last
        ? { id: last.id, seq: last.seq, author_id: last.author_id, author_name: nameOf(last.author_id), line: last.removed_at ? '' : firstLine(last.body), removed: !!last.removed_at, created_at: last.created_at }
        : null,
    }
  }

  const people = (): ChatPerson[] => roster.SEEDS.map((s) => ({ account_id: acc(s.key), name: s.name })).filter((p) => p.account_id !== self())

  const add = (c: Conv, body: string, clientId: string, replyToSeq: number | null): ChatMessage => {
    const seq = (c.messages[c.messages.length - 1]?.seq ?? 0) + 1
    const p = parse(body, c.members)
    const m: ChatMessage = {
      id: `${c.id}-m${seq}`,
      seq,
      conversation_id: c.id,
      author_id: self(),
      body,
      mentions: p.mentions,
      orders: p.cards,
      reply_to_seq: replyToSeq,
      client_id: clientId,
      edited_at: null,
      removed_at: null,
      created_at: new Date().toISOString(),
      reactions: {},
    }
    c.messages.push(m)
    c.read[self()] = seq
    c.hidden = false
    return m
  }

  return {
    async conversations() {
      await wait()
      return all()
        .filter((c) => !c.hidden)
        .map(out)
    },
    async conversation(id: string) {
      await wait(80)
      return out(find(id))
    },
    async messages(id: string, beforeSeq?: number): Promise<ChatPage> {
      await wait()
      const list = find(id).messages.filter((m) => beforeSeq === undefined || m.seq < beforeSeq)
      const page = list.slice(-50)
      return { messages: page.map((m) => ({ ...m, reactions: { ...m.reactions } })), more: list.length > page.length }
    },
    async send(id: string, body: string, clientId: string, replyToSeq?: number | null) {
      await wait(220)
      const c = find(id)
      if (c.kind === 'announce' && !c.owners.includes(self())) throw new Error('Only the owners post in Announcements.')
      const text = body.trim()
      if (!text) throw new Error('Write something first.')
      if (text.length > 4000) throw new Error('Keep it under 4,000 characters.')
      return add(c, text, clientId, replyToSeq ?? null)
    },
    async editMessage(messageId: string, body: string) {
      await wait()
      const { c, m } = findMessage(messageId)
      if (m.author_id !== self()) throw new Error('You can only edit your own messages.')
      if (Date.now() - Date.parse(m.created_at) > 15 * MIN) throw new Error('Messages can be edited for 15 minutes after sending.')
      const p = parse(body.trim(), c.members)
      Object.assign(m, { body: body.trim(), mentions: p.mentions, orders: p.cards, edited_at: new Date().toISOString() })
      return m
    },
    async removeMessage(messageId: string) {
      await wait()
      const { m } = findMessage(messageId)
      if (m.author_id !== self()) throw new Error('You can only remove your own messages.')
      Object.assign(m, { body: '', orders: [], reactions: {}, removed_at: new Date().toISOString() })
      return m
    },
    async react(messageId: string, emoji: Reaction, on: boolean) {
      await wait(80)
      const { m } = findMessage(messageId)
      const by = (m.reactions[emoji] ?? []).filter((a) => a !== self())
      const next = on ? [...by, self()] : by
      m.reactions = { ...m.reactions, [emoji]: next }
      if (!next.length) delete m.reactions[emoji]
      return m
    },
    async saveToNote(messageId: string, orderId: string) {
      await wait()
      const { m } = findMessage(messageId)
      note(orderId, `From chat, ${nameOf(m.author_id)}: ${m.body}`)
    },
    async readTo(id: string, seq: number) {
      await wait(40)
      const c = find(id)
      c.read[self()] = Math.max(c.read[self()] ?? 0, seq)
    },
    async seen(id: string, seq: number): Promise<Seen> {
      await wait(60)
      const c = find(id)
      const others = c.members.filter((m) => m !== self())
      return { seen: others.filter((m) => (c.read[m] ?? 0) >= seq).map((a) => ({ account_id: a, name: nameOf(a) })), total: others.length }
    },
    async members(id: string) {
      await wait()
      return find(id).members.map((a) => ({ account_id: a, name: a === self() ? (me()?.name ?? nameOf(a)) : nameOf(a) }))
    },
    async chatPeople() {
      await wait()
      return people()
    },
    async presence(ids: string[]): Promise<Presence[]> {
      await wait(100)
      return roster.SEEDS.filter((s) => ids.includes(acc(s.key))).map((s) => {
        const working = orders().find((o) => o.holder_name === s.name && o.holder_state === 'working')
        const base = s.key === 'meena' ? { state: 'break' as const, sentence: 'On a break' } : working ? { state: 'working' as const, sentence: `Working on ${working.number}` } : PRESENCE[s.today]!
        return {
          account_id: acc(s.key),
          ...base,
          order_id: working?.id ?? null,
          since: null,
          until: null,
          back: s.today === 'leave' ? new Date(Date.now() + DAY).toISOString() : null,
          order: working?.number ?? null,
          stage: working?.status ?? null,
        }
      })
    },
    async chatUnread() {
      await wait(60)
      const list = all().filter((c) => !c.hidden).map(out)
      return { direct: list.filter((c) => c.kind === 'direct' && !c.muted).reduce((n, c) => n + c.unread, 0), mentions: list.reduce((n, c) => n + c.mentions, 0) }
    },
    async openDirect(accountId: string) {
      await wait()
      const found = all().find((c) => c.kind === 'direct' && c.directWith === accountId)
      if (found) {
        found.hidden = false
        return out(found)
      }
      made += 1
      const c: Conv = { id: `c-new-${made}`, kind: 'direct', title: nameOf(accountId), orderId: null, directWith: accountId, members: [self(), accountId], owners: [], read: { [self()]: 0, [accountId]: 0 }, messages: [], pinned: false, hidden: false, muted: false, mutedUntil: null }
      convs.unshift(c)
      return out(c)
    },
    async newGroup(title: string, memberIds: string[]) {
      await wait()
      const name = title.trim()
      if (!name) throw new Error('Give the group a name.')
      if (!memberIds.length) throw new Error('Add at least one person.')
      made += 1
      const members = [self(), ...memberIds.filter((m) => m !== self())]
      const c: Conv = { id: `c-new-${made}`, kind: 'group', title: name, orderId: null, directWith: null, members, owners: [self()], read: Object.fromEntries(members.map((m) => [m, 0])), messages: [], pinned: false, hidden: false, muted: false, mutedUntil: null }
      convs.unshift(c)
      return out(c)
    },
    async mute(id: string, duration: Mute) {
      await wait(80)
      const c = find(id)
      c.muted = duration !== 'off'
      c.mutedUntil = typeof duration === 'number' ? new Date(Date.now() + duration * MIN).toISOString() : null
    },
    async pin(id: string, on: boolean) {
      await wait(80)
      find(id).pinned = on
    },
    async hide(id: string, on: boolean) {
      await wait(80)
      find(id).hidden = on
    },
    async leave(id: string) {
      await wait()
      const c = find(id)
      if (c.kind !== 'group') throw new Error('You can only leave groups you were added to.')
      convs = convs.filter((x) => x.id !== c.id)
    },
    async orderThread(orderId: string): Promise<OrderThread> {
      await wait(80)
      const o = orders().find((x) => x.id === orderId)
      if (!o) throw new Error('This order is no longer here.')
      const c = all().find((x) => x.orderId === orderId)
      return { conversation_id: c?.id ?? null, messages: c?.messages.filter((m) => !m.removed_at).length ?? 0, card: cardOf(o) }
    },
    async openOrderThread(orderId: string) {
      await wait()
      const found = all().find((x) => x.orderId === orderId)
      if (found) return out(found)
      const o = orders().find((x) => x.id === orderId)
      if (!o) throw new Error('This order is no longer here.')
      const holder = roster.SEEDS.find((s) => s.name === o.holder_name)
      const members = [...new Set([self(), ...(holder ? [acc(holder.key)] : []), acc('arjun')])]
      const c: Conv = { id: `c-order-${o.id}`, kind: 'order', title: o.number, orderId: o.id, directWith: null, members, owners: [], read: Object.fromEntries(members.map((m) => [m, 0])), messages: [], pinned: false, hidden: false, muted: false, mutedUntil: null }
      convs.unshift(c)
      return out(c)
    },
  }
}
