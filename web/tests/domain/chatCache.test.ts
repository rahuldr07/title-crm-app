import { QueryClient } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { connect, K, sync, watch, type Key } from '@/domain/chat/chatCache'
import { rowsOf, threadOf, type Row, type Thread } from '@/domain/chat/chat.map'

const KEY: Key = ['chat', 'me', 'reset-tenant']

const message = (seq: number, body: string) => ({
  id: `m${seq}`,
  seq,
  conversation_id: 'c9',
  author_id: 'ravi',
  body,
  mentions: [],
  orders: [],
  reply_to_seq: null,
  client_id: `k${seq}`,
  edited_at: null,
  removed_at: null,
  created_at: '2026-08-03T13:00:00Z',
  reactions: {},
})

let body = 'first words'
let reset = false
const pages: string[] = []
const stops: (() => void)[] = []

const respond = (url: string): Response => {
  if (url.startsWith('/api/chat/sync')) return Response.json({ cursor: 'c1', conversations: [], gone: [], messages: {}, reset })
  if (url.startsWith('/api/chat/conversations/c9/messages')) {
    pages.push(url)
    return Response.json({ messages: [message(1, body)], more: false })
  }
  if (url.startsWith('/api/chat/people')) return Response.json({ people: [], next_after: null })
  return Response.json({})
}

beforeEach(() => {
  body = 'first words'
  reset = false
  pages.length = 0
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string) => Promise.resolve(respond(url))),
  )
})

afterEach(() => {
  for (const stop of stops.splice(0)) stop()
  vi.unstubAllGlobals()
})

describe('a sync that resets', () => {
  it('refetches every held thread from its newest page, and an ordinary sync does not', async () => {
    const qc = new QueryClient()
    stops.push(connect(qc, KEY, 'me'))
    await sync()
    stops.push(watch('c9', 1))
    const shown = () => rowsOf(qc.getQueryData<Thread>(K(KEY).msgs('c9'))).map((r) => r.body)
    await vi.waitFor(() => expect(shown()).toEqual(['first words']))
    await sync()
    body = 'edited long ago'
    await sync()
    expect(pages).toHaveLength(1)
    expect(shown()).toEqual(['first words'])
    reset = true
    await sync()
    await vi.waitFor(() => expect(shown()).toEqual(['edited long ago']))
    expect(pages).toHaveLength(2)
  })
})

const unsent = (client: string, words: string): Row => ({ ...message(0, words), id: `p-${client}`, client_id: client, pending: { failed: null } })

async function held(rows: Row[]): Promise<() => Row[]> {
  const qc = new QueryClient()
  stops.push(connect(qc, KEY, 'me'))
  qc.setQueryData<Thread>(K(KEY).msgs('c9'), threadOf({ messages: [message(1, 'first words')], more: false }, rows))
  stops.push(watch('c9', 1))
  return () => rowsOf(qc.getQueryData<Thread>(K(KEY).msgs('c9')))
}

describe('the first sync', () => {
  it('reports a reset and refetches nothing', async () => {
    await held([])
    reset = true
    await sync()
    expect(pages).toHaveLength(0)
    await sync()
    expect(pages).toHaveLength(1)
  })
})

describe('a refetch after a reset', () => {
  it('keeps a message that was not sent yet', async () => {
    const shown = await held([unsent('kx', 'still sending')])
    await sync()
    body = 'edited long ago'
    reset = true
    await sync()
    await vi.waitFor(() => expect(shown().map((r) => r.body)).toEqual(['edited long ago', 'still sending']))
    expect(shown().filter((r) => r.pending)).toHaveLength(1)
  })

  it('drops an unsent copy of a message the page already holds', async () => {
    const shown = await held([unsent('k1', 'first words')])
    await sync()
    body = 'edited long ago'
    reset = true
    await sync()
    await vi.waitFor(() => expect(shown().map((r) => r.body)).toEqual(['edited long ago']))
    expect(shown().filter((r) => r.pending)).toHaveLength(0)
  })
})
