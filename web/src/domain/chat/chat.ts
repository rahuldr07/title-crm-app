import type { ChatKind } from '@/data/types'
import { fmtTime, MONTHS, toIst, TZ, TZ2 } from '@/shared/lib/format'

export type WhoAdds = 'owners' | 'anyone'

export type Zone = typeof TZ | typeof TZ2

export const REACTIONS = ['👍', '✅', '👀', '🙏'] as const

export type Reaction = (typeof REACTIONS)[number]

export const BODY_MAX = 4000

export const TITLE_MAX = 60

export const GROUP_MAX = 200

export const PAGE = 50

const EDIT_WINDOW_MS = 15 * 60_000

export interface Member {
  id: string
  owner: boolean
  lastReadSeq: number
}

export interface Conversation {
  id: string
  kind: ChatKind
  title: string
  lastSeq: number
  lastAt: Date | null
  members: readonly Member[]
  whoAdds: WhoAdds
  mentions: number
  mutedUntil: Date | null
  pinned: boolean
  hidden: boolean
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

const muted = (c: Pick<Conversation, 'mutedUntil'>, at: Date): boolean => !!c.mutedUntil && c.mutedUntil.getTime() > at.getTime()

export function badge(convs: readonly Conversation[], who: string, at: Date): { direct: number; mentions: number } {
  let direct = 0
  let mentions = 0
  for (const c of convs) {
    const me = memberOf(c, who)
    if (!me) continue
    if (c.kind === 'direct' && !muted(c, at)) direct += unread(c, me)
    else if (c.kind !== 'direct') mentions += c.mentions
  }
  return { direct, mentions }
}

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

const clock = (d: Date, zone: Zone): string => `${fmtTime(zone === TZ2 ? toIst(d) : d)} ${zone}`

const day = (d: Date): string => `${DAYS[d.getDay()] ?? ''} ${d.getDate()} ${MONTHS[d.getMonth()] ?? ''}`

export function presenceSentence(p: Presence, zone: Zone): string {
  switch (p.kind) {
    case 'in':
      return `Checked in at ${clock(p.since, zone)}`
    case 'working':
      return p.order ? `Working on ${p.order} · ${p.stage}` : 'Working on an order'
    case 'break':
      return `On break since ${clock(p.since, zone)}`
    case 'leave':
      return `On leave until ${day(p.until)}`
    case 'off':
      return p.back ? `Off shift · back at ${clock(p.back, zone)}` : 'Off shift'
  }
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
  }
}
