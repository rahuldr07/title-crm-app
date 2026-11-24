import type { ChatKind } from '@/data/types'
import { fmtTime, iso, MONTHS, toIst, TZ, TZ2 } from '@/shared/lib/format'

export type Zone = typeof TZ | typeof TZ2

export type WhoAdds = 'owners' | 'anyone'

export const REACTIONS = ['👍', '✅', '👀', '🙏'] as const

export const BODY_MAX = 4000

export const TITLE_MAX = 60

export const GROUP_MAX = 200

export const PAGE = 50

const EDIT_WINDOW_MS = 15 * 60_000

export const FOREVER = new Date(Date.UTC(9999, 11, 31))

export interface Member {
  id: string
  owner: boolean
  lastReadSeq: number
  readAt: Date | null
}

export interface Conversation {
  id: string
  kind: ChatKind
  title: string
  orderId?: string | null
  lastSeq: number
  lastAt: Date | null
  members: readonly Member[]
  whoAdds: WhoAdds
  mentions: number
  mutedUntil: Date | null
  pinned: boolean
  hidden: boolean
  last: { id: string; authorId: string; line: string; removed: boolean } | null
}

export interface Message {
  id: string
  seq: number
  conversationId: string
  authorId: string
  body: string
  mentions: readonly string[]
  orderIds: readonly string[]
  replyToId?: string | undefined
  clientId: string
  editedAt?: Date | undefined
  removedAt?: Date | undefined
  createdAt: Date
  reactions: Readonly<Record<string, readonly string[]>>
  pending?: { failed: string | null } | undefined
}

export type Presence =
  | { kind: 'in'; since: Date }
  | { kind: 'working'; order: string | null; stage: string }
  | { kind: 'break'; since: Date }
  | { kind: 'leave'; until: Date }
  | { kind: 'off'; back: Date | null }

export type ChatCode =
  | 'chat.not_member'
  | 'chat.read_only'
  | 'chat.edit_window'
  | 'chat.too_long'
  | 'chat.group_full'
  | 'chat.order_hidden'
  | 'chat.no_group_permission'
  | 'chat.too_fast'
  | 'chat.duplicate_mismatch'
  | 'chat.order_work'

export const memberOf = (conv: Pick<Conversation, 'members'>, who: string): Member | undefined => conv.members.find((m) => m.id === who)

export const mayPost = (conv: Pick<Conversation, 'kind' | 'members'>, who: string, announce: boolean): boolean =>
  !!memberOf(conv, who) && (conv.kind !== 'announce' || announce)

export const mayEdit = (m: Pick<Message, 'authorId' | 'createdAt' | 'removedAt'>, who: string, at: Date): boolean =>
  m.authorId === who && !m.removedAt && at.getTime() - m.createdAt.getTime() <= EDIT_WINDOW_MS

const escape = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

export function parseMentions(body: string, people: readonly { id: string; name: string }[]): string[] {
  const found = new Set<string>()
  const longest = [...people].sort((a, b) => b.name.length - a.name.length)
  let rest = body
  for (const p of longest) {
    const re = new RegExp(`@${escape(p.name)}(?![\\p{L}\\p{N}])`, 'gu')
    if (re.test(rest)) {
      found.add(p.id)
      rest = rest.replace(re, ' ')
    }
  }
  if (/@here(?![\p{L}\p{N}])/u.test(rest)) found.add('here')
  return [...found]
}

export const parseOrders = (body: string): string[] =>
  [...new Set([...body.matchAll(/(?:#|\b(?=ORD-))([A-Z0-9][A-Z0-9-]*[A-Z0-9])/gi)].map((m) => (m[1] ?? '').toUpperCase()))]

export const unread = (conv: Pick<Conversation, 'lastSeq'>, member: Pick<Member, 'lastReadSeq'>): number => Math.max(0, conv.lastSeq - member.lastReadSeq)

export const isMuted = (c: Pick<Conversation, 'mutedUntil'>, at: Date): boolean => !!c.mutedUntil && c.mutedUntil.getTime() > at.getTime()

export const firstLine = (body: string): string => (body.split('\n').find((l) => l.trim()) ?? '').replace(/\*\*/g, '').trim()

export const mayManage = (conv: Pick<Conversation, 'kind' | 'whoAdds' | 'members'>, who: string): boolean =>
  conv.kind === 'group' && (conv.whoAdds === 'anyone' || !!memberOf(conv, who)?.owner)

export function badge(convs: readonly Conversation[], who: string, at: Date): { direct: number; mentions: number } {
  let direct = 0
  let mentions = 0
  for (const c of convs) {
    const me = memberOf(c, who)
    if (!me) continue
    if (c.kind === 'direct' && !isMuted(c, at)) direct += unread(c, me)
    else mentions += c.mentions
  }
  return { direct, mentions }
}

export function chatRefusal(code: ChatCode, lead?: string): string {
  switch (code) {
    case 'chat.not_member':
      return 'You are not in this conversation. Ask someone in it to add you.'
    case 'chat.read_only':
      return 'Only people who make announcements can post here. Message them directly instead.'
    case 'chat.edit_window':
      return 'You can edit your own message for 15 minutes after sending it. Send a new message instead.'
    case 'chat.too_long':
      return `A message is 1 to ${BODY_MAX.toLocaleString('en-US')} characters. Shorten it, or send it in parts.`
    case 'chat.group_full':
      return `A group holds at most ${GROUP_MAX} people. Remove someone first, or start another group.`
    case 'chat.order_hidden':
      return 'This message names an order you cannot see. Take the order number out, or ask its lead to post it.'
    case 'chat.no_group_permission':
      return `You need permission to make groups. Ask ${lead ?? 'your lead'} to make one for you.`
    case 'chat.too_fast':
      return 'You are sending messages too fast. Wait a minute, then send again.'
    case 'chat.duplicate_mismatch':
      return 'This message was already sent with different text. Refresh the conversation, then send it again.'
    case 'chat.order_work':
      return 'Only people who work this order can post in its thread.'
  }
}

export const messageCount = (n: number): string => `${n} ${n === 1 ? 'message' : 'messages'}`

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

export const clockIn = (d: Date, zone: Zone): string => `${fmtTime(zone === TZ2 ? toIst(d) : d)} ${zone}`

const day = (d: Date): string => `${DAYS[d.getDay()] ?? ''} ${d.getDate()} ${MONTHS[d.getMonth()] ?? ''}`

const wall = (d: Date, zone: Zone): Date => (zone === TZ2 ? toIst(d) : d)

const backAt = (back: Date, zone: Zone, at: Date): string =>
  iso(wall(back, zone)) === iso(wall(at, zone)) ? `back at ${clockIn(back, zone)}` : `back ${day(wall(back, zone))} at ${clockIn(back, zone)}`

export function presenceSentence(p: Presence, zone: Zone, at: Date): string {
  switch (p.kind) {
    case 'in':
      return `Checked in at ${clockIn(p.since, zone)}`
    case 'working':
      return p.order ? `Working on ${p.order} · ${p.stage}` : 'Working on an order'
    case 'break':
      return `On break since ${clockIn(p.since, zone)}`
    case 'leave':
      return `On leave until ${day(p.until)}`
    case 'off':
      return p.back ? `Off shift · ${backAt(p.back, zone, at)}` : 'Off shift'
  }
}
