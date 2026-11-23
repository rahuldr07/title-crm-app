import { memberOf, unread, type Conversation, type Message, type Zone } from '@/domain/chat/chat'
import type { Opt } from '@/shared/lib/listbox'
import type { Suggestions } from '@/shared/ui/MentionInput'
import { iso, MONTHS, toIst, TZ, TZ2 } from '@/shared/lib/format'

type Token = { k: 'text' | 'bold' | 'link' | 'mention' | 'order'; t: string }

export interface Line {
  bullet: boolean
  tokens: Token[]
}

const escape = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

const GROUP_MS = 5 * 60_000

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

export const zoneFor = (all: boolean, depts: number): Zone => (all && !depts ? TZ : TZ2)

const shown = (d: Date, zone: Zone): Date => (zone === TZ2 ? toIst(d) : d)

export function dayLabel(d: Date, at: Date, zone: Zone): string {
  const day = shown(d, zone)
  const today = shown(at, zone)
  const gap = Math.round((Date.UTC(today.getFullYear(), today.getMonth(), today.getDate()) - Date.UTC(day.getFullYear(), day.getMonth(), day.getDate())) / 86_400_000)
  if (gap === 0) return 'Today'
  if (gap === 1) return 'Yesterday'
  return `${DAYS[day.getDay()] ?? ''} ${day.getDate()} ${MONTHS[day.getMonth()] ?? ''}`
}

export interface Row {
  m: Message
  day: string | null
  cont: boolean
}

export function rowsOf(messages: readonly Message[], at: Date, zone: Zone): Row[] {
  let last: Message | null = null
  return messages.map((m) => {
    const key = iso(shown(m.createdAt, zone))
    const newDay = !last || iso(shown(last.createdAt, zone)) !== key
    const cont = !!last && !newDay && last.authorId === m.authorId && !last.removedAt && !m.replyToId && m.createdAt.getTime() - last.createdAt.getTime() <= GROUP_MS
    last = m
    return { m, day: newDay ? dayLabel(m.createdAt, at, zone) : null, cont }
  })
}

export function linesOf(body: string, names: readonly string[]): Line[] {
  const people = [...names].sort((a, b) => b.length - a.length).map(escape)
  const mention = people.length ? `@(?:here|${people.join('|')})` : '@here'
  const re = new RegExp(`(\\*\\*[^*\\n]+\\*\\*)|(https?:\\/\\/[^\\s]+)|(${mention})(?![\\p{L}\\p{N}])|(#[A-Za-z0-9][A-Za-z0-9-]*[A-Za-z0-9]|\\b[Oo][Rr][Dd]-\\d+)`, 'gu')
  return body.split('\n').map((raw) => {
    const bullet = /^\s*[-*•]\s+/.test(raw)
    const line = bullet ? raw.replace(/^\s*[-*•]\s+/, '') : raw
    const tokens: Token[] = []
    let at = 0
    for (const hit of line.matchAll(re)) {
      const i = hit.index
      if (i > at) tokens.push({ k: 'text', t: line.slice(at, i) })
      const [all, bold, link, who] = hit
      if (bold) tokens.push({ k: 'bold', t: bold.slice(2, -2) })
      else if (link) tokens.push({ k: 'link', t: link })
      else if (who) tokens.push({ k: 'mention', t: who })
      else tokens.push({ k: 'order', t: all })
      at = i + all.length
    }
    if (at < line.length) tokens.push({ k: 'text', t: line.slice(at) })
    return { bullet, tokens }
  })
}

export const orderIdOf = (token: string): string => token.replace(/^#/, '').toUpperCase()

export const firstLine = (body: string): string => (body.split('\n').find((l) => l.trim()) ?? '').replace(/\*\*/g, '').trim()

export const unreadOf = (c: Conversation, me: string): number => {
  const m = memberOf(c, me)
  return m ? unread(c, m) : 0
}

export const isMuted = (c: Conversation, at: Date): boolean => !!c.mutedUntil && c.mutedUntil.getTime() > at.getTime()

export function seenLine(c: Conversation, last: Message, me: string, clock: (d: Date) => string): string {
  const others = c.members.filter((m) => m.id !== me)
  if (c.kind === 'direct') {
    const other = others[0]
    if (!other || other.lastReadSeq < last.seq) return 'Sent'
    return other.readAt ? `Seen ${clock(other.readAt)}` : 'Seen'
  }
  return `Seen by ${others.filter((m) => m.lastReadSeq >= last.seq).length} of ${others.length}`
}

export function announceOf(fresh: readonly Message[], name: (id: string) => string): string {
  return fresh.map((m) => `${name(m.authorId)}: ${firstLine(m.body)}`).join('. ')
}

export interface Person {
  id: string
  name: string
  desc?: string | undefined
}

export function suggestions(before: string, people: readonly Person[], room: boolean, orders: (q: string) => readonly string[]): Suggestions | null {
  const at = /(^|\s)@([^@#\n]{0,30})$/.exec(before)
  if (at) {
    const q = (at[2] ?? '').toLowerCase()
    const options: Opt<string>[] = people
      .filter((p) => p.name.toLowerCase().startsWith(q) || p.name.toLowerCase().split(' ').some((w) => w.startsWith(q)))
      .map((p) => ({ v: p.id, label: p.name, ...(p.desc ? { desc: p.desc } : {}) }))
    if (room && 'here'.startsWith(q)) options.push({ v: 'here', label: 'here', desc: 'Everyone in this conversation who is checked in' })
    if (options.length) return { at: at.index + (at[1] ?? '').length, title: 'People in this conversation', options: options.slice(0, 8), person: true }
  }
  const ord = /(^|\s)(#|ORD-)([A-Za-z0-9-]*)$/i.exec(before)
  if (!ord) return null
  const options = orders(ord[3] ?? '').map((id) => ({ v: id, label: id }))
  return options.length ? { at: ord.index + (ord[1] ?? '').length, title: 'Orders you can see', options } : null
}

export const inserted = (o: Opt<string>, people: boolean): string => (people ? `@${o.label} ` : `#${o.v} `)
