import { describe, expect, it } from 'vitest'
import { badge, chatRefusal, firstLine, isMuted, mayEdit, mayManage, mayPost, parseMentions, parseOrders, presenceSentence, unread, type ChatCode, type Conversation } from '@/domain/chat/chat'
import { heldSeq, mergeRows, threadOf, upsertConvs, type Row } from '@/domain/chat/chat.map'
import type { WireConv } from '@/domain/chat/chat.api'

const AT = new Date(2026, 7, 3, 9, 0)
const min = (n: number): Date => new Date(AT.getTime() + n * 60_000)

const conv = (over: Partial<Conversation> = {}): Conversation => ({
  id: 'c1',
  kind: 'group',
  title: 'Closers',
  lastSeq: 5,
  lastAt: AT,
  members: [
    { id: 'me', owner: false, lastReadSeq: 2, readAt: null },
    { id: 'ravi', owner: true, lastReadSeq: 5, readAt: null },
  ],
  whoAdds: 'owners',
  mentions: 1,
  mutedUntil: null,
  pinned: false,
  hidden: false,
  last: null,
  ...over,
})

const row = (seq: number, over: Partial<Row> = {}): Row => ({
  id: `m${seq}`,
  seq,
  conversation_id: 'c1',
  author_id: 'ravi',
  body: `line ${seq}`,
  mentions: [],
  orders: [],
  reply_to_seq: null,
  client_id: `k${seq}`,
  edited_at: null,
  removed_at: null,
  created_at: '2026-08-03T13:00:00Z',
  reactions: {},
  ...over,
})

const wire = (id: string, title = id): WireConv => ({
  id,
  kind: 'group',
  title,
  order_id: null,
  direct_with: null,
  who_adds: 'owners',
  role: 'member',
  member_count: 2,
  last_seq: 0,
  last_message_at: null,
  last_read_seq: 0,
  unread: 0,
  mentions: 0,
  muted: false,
  muted_until: null,
  pinned: false,
  hidden: false,
  last_message: null,
})

describe('who may post and edit', () => {
  it('lets members post, and only announcers in Announcements', () => {
    expect(mayPost(conv(), 'me', false)).toBe(true)
    expect(mayPost(conv(), 'stranger', true)).toBe(false)
    expect(mayPost(conv({ kind: 'announce' }), 'me', false)).toBe(false)
    expect(mayPost(conv({ kind: 'announce' }), 'me', true)).toBe(true)
  })

  it('keeps the edit window open for exactly fifteen minutes', () => {
    const m = { authorId: 'me', createdAt: AT, removedAt: undefined }
    expect(mayEdit(m, 'me', min(15))).toBe(true)
    expect(mayEdit(m, 'me', new Date(min(15).getTime() + 1))).toBe(false)
    expect(mayEdit(m, 'ravi', AT)).toBe(false)
    expect(mayEdit({ ...m, removedAt: AT }, 'me', AT)).toBe(false)
  })

  it('lets owners manage a group, and anyone when the group says so', () => {
    expect(mayManage(conv(), 'ravi')).toBe(true)
    expect(mayManage(conv(), 'me')).toBe(false)
    expect(mayManage(conv({ whoAdds: 'anyone' }), 'me')).toBe(true)
    expect(mayManage(conv({ kind: 'room', whoAdds: 'anyone' }), 'me')).toBe(false)
  })
})

describe('reading a message', () => {
  const people = [
    { id: 'asha', name: 'Asha' },
    { id: 'asha-rao', name: 'Asha Rao' },
    { id: 'ravi', name: 'Ravi' },
  ]

  it('matches the longest name first and whole words only', () => {
    expect(parseMentions('hi @Asha Rao', people)).toEqual(['asha-rao'])
    expect(parseMentions('@Asha and @Asha Rao', people)).toEqual(['asha-rao', 'asha'])
    expect(parseMentions('@Ravikumar and @Ravi2', people)).toEqual([])
    expect(parseMentions('@Ravi, thanks', people)).toEqual(['ravi'])
    expect(parseMentions('@here and @heresy', people)).toEqual(['here'])
  })

  it('finds order numbers with or without #, upper-cased and once each', () => {
    expect(parseOrders('see #ord-00012, ORD-00012 and ORD-7 and #A1')).toEqual(['ORD-00012', 'ORD-7', 'A1'])
    expect(parseOrders('no orders, # here or xORD-1')).toEqual([])
  })

  it('shows the first line that has words, without bold marks', () => {
    expect(firstLine('\n  \n**Lien** cleared\nmore')).toBe('Lien cleared')
    expect(firstLine('   ')).toBe('')
  })
})

describe('counting what is unread', () => {
  it('is last seq less the read pointer, never below zero', () => {
    expect(unread({ lastSeq: 9 }, { lastReadSeq: 4 })).toBe(5)
    expect(unread({ lastSeq: 3 }, { lastReadSeq: 4 })).toBe(0)
  })

  it('counts a mute only while it lasts', () => {
    expect(isMuted({ mutedUntil: min(1) }, AT)).toBe(true)
    expect(isMuted({ mutedUntil: AT }, AT)).toBe(false)
    expect(isMuted({ mutedUntil: null }, AT)).toBe(false)
  })

  it('badges direct messages by unread and the rest by mentions, a muted direct by its mentions only', () => {
    const direct = conv({ id: 'd', kind: 'direct', lastSeq: 7, mentions: 3 })
    const muted = conv({ id: 'm', kind: 'direct', lastSeq: 9, mutedUntil: min(30) })
    const room = conv({ id: 'r', kind: 'room', mentions: 2 })
    const away = conv({ id: 'x', members: [] })
    expect(badge([direct, muted, room, away], 'me', AT)).toEqual({ direct: 5, mentions: 3 })
  })
})

describe('the refusals', () => {
  const codes: ChatCode[] = [
    'chat.not_member',
    'chat.read_only',
    'chat.edit_window',
    'chat.too_long',
    'chat.group_full',
    'chat.order_hidden',
    'chat.no_group_permission',
    'chat.too_fast',
    'chat.duplicate_mismatch',
    'chat.order_work',
  ]

  it('says what happened and what to do for every code, in the backend’s words', () => {
    const said = codes.map((c) => chatRefusal(c))
    expect(new Set(said).size).toBe(codes.length)
    for (const s of said) expect(s).toMatch(/^[A-Z].*\.$/)
    expect(chatRefusal('chat.too_long')).toBe('A message is 1 to 4,000 characters. Shorten it, or send it in parts.')
    expect(chatRefusal('chat.group_full')).toBe('A group holds at most 200 people. Remove someone first, or start another group.')
  })

  it('names the lead who can make a group', () => {
    expect(chatRefusal('chat.no_group_permission', 'Ashok S')).toBe('You need permission to make groups. Ask Ashok S to make one for you.')
    expect(chatRefusal('chat.no_group_permission')).toContain('Ask your lead')
  })
})

describe('the presence sentences', () => {
  it('says checked in, in the reader’s zone', () => {
    expect(presenceSentence({ kind: 'in', since: AT }, 'ET', AT)).toBe('Checked in at 9:00 AM ET')
    expect(presenceSentence({ kind: 'in', since: AT }, 'IST', AT)).toBe('Checked in at 6:30 PM IST')
  })

  it('says working, naming the order only when it is shown', () => {
    expect(presenceSentence({ kind: 'working', order: 'ORD-00012', stage: 'Typing QC' }, 'ET', AT)).toBe('Working on ORD-00012 · Typing QC')
    expect(presenceSentence({ kind: 'working', order: null, stage: 'Typing QC' }, 'ET', AT)).toBe('Working on an order')
  })

  it('says on break since', () => {
    expect(presenceSentence({ kind: 'break', since: min(-10) }, 'ET', AT)).toBe('On break since 8:50 AM ET')
  })

  it('says on leave until a day', () => {
    expect(presenceSentence({ kind: 'leave', until: new Date(2026, 7, 7) }, 'IST', AT)).toBe('On leave until Fri 7 Aug')
  })

  it('says off shift, with when they are back today or on another day', () => {
    expect(presenceSentence({ kind: 'off', back: null }, 'ET', AT)).toBe('Off shift')
    expect(presenceSentence({ kind: 'off', back: min(240) }, 'ET', AT)).toBe('Off shift · back at 1:00 PM ET')
    expect(presenceSentence({ kind: 'off', back: min(60 * 24) }, 'ET', AT)).toBe('Off shift · back Tue 4 Aug at 9:00 AM ET')
    expect(presenceSentence({ kind: 'off', back: min(240) }, 'IST', AT)).toBe('Off shift · back at 10:30 PM IST')
    expect(presenceSentence({ kind: 'off', back: min(360) }, 'IST', AT)).toBe('Off shift · back Tue 4 Aug at 12:30 AM IST')
  })
})

describe('merging what a sync brings', () => {
  it('appends new rows after the held seq and replaces a pending row by its client id', () => {
    const pending = row(0, { id: 'tmp', client_id: 'k4', pending: { failed: null } })
    const t = threadOf({ messages: [row(1), row(2), row(3)], more: false }, [pending])
    expect(heldSeq(t)).toBe(3)
    const merged = mergeRows(t, [row(4), row(5)], 3)
    expect(merged.pages[0]?.messages.map((r) => [r.seq, !!r.pending])).toEqual([
      [1, false],
      [2, false],
      [3, false],
      [4, false],
      [5, false],
    ])
  })

  it('replaces an edited row in place', () => {
    const t = threadOf({ messages: [row(1), row(2)], more: false })
    const merged = mergeRows(t, [row(2, { body: 'edited' })], 2)
    expect(merged.pages[0]?.messages.map((r) => r.body)).toEqual(['line 1', 'edited'])
  })

  it('starts again from the latest page when a gap opens', () => {
    const t = threadOf({ messages: [row(1), row(2)], more: false })
    const merged = mergeRows(t, [row(80), row(81)], 2)
    expect(merged.pages).toHaveLength(1)
    expect(merged.pages[0]?.messages.map((r) => r.seq)).toEqual([80, 81])
    expect(merged.pages[0]?.more).toBe(true)
  })

  it('drops conversations the person has left and replaces changed ones', () => {
    const list = [wire('a'), wire('b'), wire('c')]
    expect(upsertConvs(list, [wire('b', 'Renamed')], ['c']).map((c) => [c.id, c.title])).toEqual([
      ['a', 'a'],
      ['b', 'Renamed'],
    ])
    expect(upsertConvs(list, [wire('c')], ['c']).map((c) => c.id)).toEqual(['a', 'b'])
  })
})
