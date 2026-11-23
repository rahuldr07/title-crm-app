import type { ChatSeedConversation, ChatSeedMessage } from './types'

const conv = (id: string, kind: ChatSeedConversation['kind'], title: string, members: string[], read: number, more: Partial<ChatSeedConversation> = {}): ChatSeedConversation => ({
  id,
  kind,
  title,
  members,
  owners: [],
  whoAdds: 'owners',
  dept: '',
  read,
  ...more,
})

export const CHAT_CONVERSATIONS: ChatSeedConversation[] = [
  conv('c1', 'direct', '', ['hw', 'sk'], 2),
  conv('c2', 'direct', '', ['sk', 'pn'], 3),
  conv('c3', 'direct', '', ['us', 'jr'], 2),
  conv('c4', 'direct', '', ['hw', 'us'], 2),
  conv('c5', 'room', 'Search', [], 3, { dept: 'Search' }),
  conv('c6', 'room', 'Typing', [], 2, { dept: 'Typing' }),
  conv('c7', 'group', 'Weekend cover', ['hw', 'sk', 'us', 'jr', 'pn'], 2, { owners: ['hw'] }),
  conv('c8', 'announce', 'Announcements', [], 1, { owners: ['hw'] }),
]

let n = 0

const msg = (c: string, seq: number, by: string, min: number, body: string, more: Partial<ChatSeedMessage> = {}): ChatSeedMessage => {
  n += 1
  return {
    id: `m${n}`,
    seq,
    conv: c,
    by,
    body,
    min,
    mentions: [],
    orders: [],
    replyTo: '',
    clientId: `seed-${n}`,
    edited: null,
    removed: null,
    reactions: {},
    ...more,
  }
}

export const CHAT_MESSAGES: ChatSeedMessage[] = [
  msg('c1', 1, 'hw', -95, 'Ashok, can Typing take two more rush orders tonight?'),
  msg('c1', 2, 'sk', -90, 'Yes. Pavan has room once #4192337-1 is done.', { orders: ['4192337-1'] }),
  msg('c1', 3, 'hw', -12, 'Thanks. The client is asking about #4192033-2. Any update?', { orders: ['4192033-2'] }),
  msg('c1', 4, 'sk', -6, 'It is in Typing now and back to QC by 7.'),
  msg('c2', 1, 'sk', -240, '@Pavan Kumar please pick up #4192337-1 after lunch.', { mentions: ['pn'], orders: ['4192337-1'] }),
  msg('c2', 2, 'pn', -230, 'On it.', { reactions: { '👍': ['sk'] } }),
  msg('c2', 3, 'pn', -40, 'Done, sent to QC.', { edited: -38 }),
  msg('c2', 4, 'sk', -20, 'Great work, thank you.'),
  msg('c3', 1, 'us', -60, 'JP, the vesting on #4192321-1 looks odd. Can you check the 2019 deed?', { orders: ['4192321-1'] }),
  msg('c3', 2, 'jr', -50, 'Checking now.'),
  msg('c3', 3, 'jr', -15, 'Found it: a corrective deed. I left a note on the order.'),
  msg('c4', 1, 'hw', -300, 'Uma, thank you for staying late on Friday.'),
  msg('c4', 2, 'us', -280, 'Happy to help.', { reactions: { '🙏': ['hw'] } }),
  msg('c5', 1, 'jr', -180, 'Heads up: the Allegheny county site is slow today.'),
  msg('c5', 2, 'us', -170, 'Noted, thanks.'),
  msg('c5', 3, 'sm', -100, 'Is anyone on #4192361-1? The documents came back.', { orders: ['4192361-1'] }),
  msg('c5', 4, 'jr', -25, '@Uma Sankar can you look at #4192033-2 before QC?', { mentions: ['us'], orders: ['4192033-2'] }),
  msg('c5', 5, 'dn', -10, 'Wrong room, sorry.', { removed: -9 }),
  msg('c6', 1, 'sk', -200, 'Typing targets for today are on the board.'),
  msg('c6', 2, 'dk', -150, 'Thanks Ashok.', { reactions: { '👀': ['pn'] } }),
  msg('c6', 3, 'pn', -30, 'Two LIEN orders came in. I will take the first.', { replyTo: 'm19' }),
  msg('c7', 1, 'hw', -1440, 'Who can cover the Saturday shift?'),
  msg('c7', 2, 'sk', -1400, 'I can, until 2 PM IST.', { reactions: { '✅': ['hw'] } }),
  msg('c7', 3, 'us', -35, '@Harry Whitfield I can take the afternoon.', { mentions: ['hw'] }),
  msg('c8', 1, 'hw', -2880, 'Welcome to team chat. Direct messages and mentions show on the chat button.'),
  msg('c8', 2, 'hw', -45, 'Diwali leave requests are open until 15 Oct.'),
]
