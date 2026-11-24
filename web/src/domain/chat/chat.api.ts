import { z } from 'zod/mini'
import { http } from '@/shared/lib/http/client'

const Last = z.object({
  id: z.string(),
  seq: z.number(),
  author_id: z.string(),
  author_name: z.nullable(z.string()),
  line: z.string(),
  removed: z.boolean(),
  created_at: z.string(),
})

const Conv = z.object({
  id: z.string(),
  kind: z.enum(['direct', 'room', 'group', 'announce', 'order']),
  title: z.string(),
  order_id: z.nullable(z.string()),
  direct_with: z.nullable(z.string()),
  who_adds: z.enum(['owners', 'anyone']),
  role: z.nullable(z.enum(['owner', 'member'])),
  member_count: z.number(),
  last_seq: z.number(),
  last_message_at: z.nullable(z.string()),
  last_read_seq: z.number(),
  unread: z.number(),
  mentions: z.number(),
  muted: z.boolean(),
  muted_until: z.nullable(z.string()),
  pinned: z.boolean(),
  hidden: z.boolean(),
  last_message: z.nullable(Last),
})

const Card = z.object({
  id: z.string(),
  number: z.string(),
  client: z.string(),
  address: z.string(),
  status: z.string(),
  holder: z.nullable(z.string()),
  due_at: z.string(),
  delivered_at: z.nullable(z.string()),
  works: z.boolean(),
})

const Msg = z.object({
  id: z.string(),
  seq: z.number(),
  conversation_id: z.string(),
  author_id: z.string(),
  body: z.string(),
  mentions: z.array(z.string()),
  orders: z.array(Card),
  reply_to_seq: z.nullable(z.number()),
  client_id: z.string(),
  edited_at: z.nullable(z.string()),
  removed_at: z.nullable(z.string()),
  created_at: z.string(),
  reactions: z.record(z.string(), z.array(z.string())),
})

const Page = z.object({ messages: z.array(Msg), more: z.boolean() })

const Person = z.object({ account_id: z.string(), name: z.string() })

const People = z.object({ people: z.array(Person), next_after: z.nullable(z.string()) })

const Sync = z.object({
  cursor: z.string(),
  conversations: z.array(Conv),
  gone: z.array(z.string()),
  messages: z.record(z.string(), z.array(Msg)),
  reset: z.boolean(),
})

const OrderThread = z.object({ conversation_id: z.nullable(z.string()), messages: z.number(), card: Card })

const Seen = z.object({ seen: z.array(Person), total: z.number() })

const Presence = z.object({
  account_id: z.string(),
  state: z.enum(['in', 'working', 'break', 'leave', 'off']),
  since: z.nullable(z.string()),
  until: z.nullable(z.string()),
  back: z.nullable(z.string()),
  order: z.nullable(z.string()),
  stage: z.nullable(z.string()),
})

export type WireConv = z.infer<typeof Conv>
export type WireMessage = z.infer<typeof Msg>
export type WireCard = z.infer<typeof Card>
export type WirePage = z.infer<typeof Page>
export type WirePerson = z.infer<typeof Person>
export type WirePresence = z.infer<typeof Presence>
export type WireOrderThread = z.infer<typeof OrderThread>

const at = (id: string) => `/chat/conversations/${id}`

export function fetchSync(since: string | null, open: readonly string[]) {
  const q = new URLSearchParams(since ? { since } : {})
  for (const o of open) q.append('open', o)
  return http.get(`/chat/sync?${q.toString()}`, { schema: Sync, poll: true })
}

export const fetchUnread = () => http.get('/chat/unread', { schema: z.object({ direct: z.number(), mentions: z.number() }), poll: true })

export const fetchPage = (id: string, before?: number) =>
  http.get(`${at(id)}/messages?${new URLSearchParams(before ? { before_seq: String(before) } : {}).toString()}`, { schema: Page })

export const fetchPresence = (ids: readonly string[]) =>
  http.get(`/chat/presence?${new URLSearchParams(ids.map((id) => ['ids', id])).toString()}`, { schema: z.array(Presence), poll: true })

export const fetchSeen = (id: string, seq: number) => http.get(`${at(id)}/seen?seq=${seq}`, { schema: Seen, poll: true })

async function everyone(path: string): Promise<WirePerson[]> {
  const all: WirePerson[] = []
  let after: string | null = null
  do {
    const q: URLSearchParams = new URLSearchParams({ limit: '200', ...(after ? { after } : {}) })
    const page: z.infer<typeof People> = await http.get(`${path}?${q.toString()}`, { schema: People, poll: true })
    all.push(...page.people)
    after = page.next_after
  } while (after)
  return all
}

export const fetchPeople = () => everyone('/chat/people')

export const fetchMembers = (id: string) => everyone(`${at(id)}/members`)

export const sendMessage = (id: string, body: string, clientId: string, replyToSeq: number | null) =>
  http.post(`${at(id)}/messages/add`, { body, client_id: clientId, reply_to_seq: replyToSeq }, { schema: Msg })

export const changeMessage = (id: string, body: string) => http.post(`/chat/messages/${id}/change`, { body }, { schema: Msg })

export const removeMessage = (id: string) => http.post(`/chat/messages/${id}/remove`, undefined, { schema: Msg })

export const react = (id: string, emoji: string, on: boolean) => http.post(`/chat/messages/${id}/reactions/${on ? 'add' : 'remove'}`, { emoji }, { schema: Msg })

export const fetchOrderThread = (orderId: string) => http.get(`/chat/orders/${orderId}/thread`, { schema: OrderThread })

export const openOrderThread = (orderId: string) => http.post(`/chat/orders/${orderId}/thread/open`, undefined, { schema: Conv })

export const saveToNote = (id: string, orderId: string) => http.post(`/chat/messages/${id}/save-to-note`, { order_id: orderId })

export const markRead = (id: string, seq: number) => http.post(`${at(id)}/read`, { seq }, { schema: Conv })

export const mute = (id: string, duration: number | 'off' | 'forever') => http.post(`${at(id)}/mute`, { duration }, { schema: Conv })

export const flag = (id: string, what: 'pin' | 'hide', on: boolean) => http.post(`${at(id)}/${what}`, { on }, { schema: Conv })

export const rename = (id: string, title: string) => http.post(`${at(id)}/change`, { title }, { schema: Conv })

export const addMembers = (id: string, accountIds: readonly string[]) => http.post(`${at(id)}/members/add`, { account_ids: accountIds }, { schema: Conv })

export const removeMember = (id: string, accountId: string) => http.post(`${at(id)}/members/${accountId}/remove`, undefined, { schema: Conv })

export const leave = (id: string) => http.post(`${at(id)}/leave`)

export const openDirect = (accountId: string) => http.post('/chat/directs/open', { account_id: accountId }, { schema: Conv })

export const createGroup = (title: string, memberIds: readonly string[], whoAdds: 'owners' | 'anyone') =>
  http.post('/chat/groups/add', { title, member_ids: memberIds, who_adds: whoAdds }, { schema: Conv })
