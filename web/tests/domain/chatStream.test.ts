import { QueryClient } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { connect, expect as expectEcho } from '@/domain/chat/chatCache'
import { leads, run } from '@/domain/chat/chatStream'

interface Note {
  type: string
  data: Record<string, string>
}

class FakeSource {
  static CLOSED = 2
  static OPEN = 1
  static all: FakeSource[] = []
  readyState = 0
  onopen: (() => void) | null = null
  onerror: (() => void) | null = null
  private heard = new Map<string, ((m: { data: string }) => void)[]>()

  readonly url: string

  constructor(url: string) {
    this.url = url
    FakeSource.all.push(this)
  }

  addEventListener(type: string, fn: (m: { data: string }) => void): void {
    this.heard.set(type, [...(this.heard.get(type) ?? []), fn])
  }

  close(): void {
    this.readyState = FakeSource.CLOSED
  }

  up(): void {
    this.readyState = FakeSource.OPEN
    this.onopen?.()
  }

  emit(type: string, data: Record<string, string> = {}): void {
    for (const fn of this.heard.get(type) ?? []) fn({ data: JSON.stringify(data) })
  }
}

class Bus {
  log: Note[] = []
  members = new Set<FakeChannel>()
}

const bus = new Bus()

class FakeChannel {
  onmessage: ((e: { data: Note }) => void) | null = null

  constructor() {
    bus.members.add(this)
  }

  postMessage(data: Note): void {
    bus.log.push(data)
    for (const other of bus.members) if (other !== this) other.onmessage?.({ data })
  }

  close(): void {
    bus.members.delete(this)
  }
}

class FakeLocks {
  private held = false
  private waiting: (() => void)[] = []

  request(_name: string, opts: { signal: AbortSignal }, take: () => Promise<void>): Promise<void> {
    return new Promise((resolve, reject) => {
      const go = () => {
        this.held = true
        void take().then(() => {
          this.held = false
          resolve()
          this.waiting.shift()?.()
        })
      }
      opts.signal.addEventListener('abort', () => {
        const at = this.waiting.indexOf(go)
        if (at < 0) return
        this.waiting.splice(at, 1)
        reject(new Error('aborted'))
      })
      if (this.held) this.waiting.push(go)
      else go()
    })
  }
}

const SYNC = { cursor: 'c1', conversations: [], gone: [], messages: {}, reset: false }
const syncs: string[] = []
let stops: (() => void)[] = []
let tenant = 0

const respond = (url: string): Response => {
  if (url.startsWith('/api/chat/sync')) {
    syncs.push(url)
    return Response.json(SYNC)
  }
  if (url.startsWith('/api/chat/people')) return Response.json({ people: [], next_after: null })
  if (url.startsWith('/api/chat/unread')) return Response.json({ direct: 0, mentions: 0 })
  return Response.json({})
}

const settle = () => vi.advanceTimersByTimeAsync(0)

function start(): () => void {
  const stop = run(() => false)
  stops.push(stop)
  return stop
}

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'performance'] })
  vi.spyOn(Math, 'random').mockReturnValue(0)
  FakeSource.all = []
  bus.log = []
  bus.members.clear()
  syncs.length = 0
  const win = Object.assign(new EventTarget(), {
    setTimeout: (fn: () => void, ms?: number) => setTimeout(fn, ms),
    clearTimeout: (id?: number) => clearTimeout(id),
    setInterval: (fn: () => void, ms?: number) => setInterval(fn, ms),
    clearInterval: (id?: number) => clearInterval(id),
  })
  vi.stubGlobal('window', win)
  vi.stubGlobal('document', Object.assign(new EventTarget(), { visibilityState: 'visible', hasFocus: () => true }))
  vi.stubGlobal('EventSource', FakeSource)
  vi.stubGlobal('BroadcastChannel', FakeChannel)
  vi.stubGlobal('navigator', {})
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string) => Promise.resolve(respond(url))),
  )
  tenant += 1
  stops.push(connect(new QueryClient(), ['chat', 'me', `t${tenant}`], 'me'))
  await settle()
})

afterEach(() => {
  for (const stop of stops.reverse()) stop()
  stops = []
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('the live stream', () => {
  it('syncs once on start and opens one stream as the leader', async () => {
    start()
    await settle()
    expect(syncs).toHaveLength(1)
    expect(FakeSource.all.map((s) => s.url)).toEqual(['/api/chat/stream'])
    expect(leads()).toBe(true)
  })

  it('folds a burst of wakes into one sync after half a second', async () => {
    start()
    await settle()
    const [source] = FakeSource.all
    source?.up()
    for (let i = 0; i < 5; i++) source?.emit('wake', { k: 'message', c: 'c9', a: 'ravi' })
    await vi.advanceTimersByTimeAsync(499)
    expect(syncs).toHaveLength(1)
    await vi.advanceTimersByTimeAsync(1)
    expect(syncs).toHaveLength(2)
    await vi.advanceTimersByTimeAsync(5_000)
    expect(syncs).toHaveLength(2)
  })

  it('syncs at once on a resync and not at all on the echo of its own send', async () => {
    start()
    await settle()
    const [source] = FakeSource.all
    source?.up()
    source?.emit('resync')
    await settle()
    expect(syncs).toHaveLength(2)
    expectEcho('c9')
    source?.emit('wake', { k: 'message', c: 'c9', a: 'me' })
    await vi.advanceTimersByTimeAsync(5_000)
    expect(syncs).toHaveLength(2)
    source?.emit('wake', { k: 'message', c: 'c9', a: 'me' })
    await vi.advanceTimersByTimeAsync(500)
    expect(syncs).toHaveLength(3)
  })

  it('reopens a stream that has been silent past the watchdog, and not one that pings', async () => {
    start()
    await settle()
    FakeSource.all[0]?.up()
    await vi.advanceTimersByTimeAsync(50_000)
    FakeSource.all[0]?.emit('ping')
    await vi.advanceTimersByTimeAsync(25_000)
    expect(FakeSource.all).toHaveLength(1)
    await vi.advanceTimersByTimeAsync(45_000)
    expect(FakeSource.all).toHaveLength(2)
    expect(FakeSource.all[0]?.readyState).toBe(FakeSource.CLOSED)
  })

  it('reconnects after a closed stream with a growing wait', async () => {
    start()
    await settle()
    const first = FakeSource.all[0]
    first?.close()
    first?.onerror?.()
    await vi.advanceTimersByTimeAsync(3_999)
    expect(FakeSource.all).toHaveLength(1)
    await vi.advanceTimersByTimeAsync(1)
    expect(FakeSource.all).toHaveLength(2)
  })
})

describe('two tabs', () => {
  beforeEach(() => {
    vi.stubGlobal('navigator', { locks: new FakeLocks() })
  })

  it('opens one stream, relays it to the other tab and hands over when the leader closes', async () => {
    const asks = () => bus.log.filter((n) => n.type === 'ask').length
    const first = start()
    await settle()
    start()
    await settle()
    expect(FakeSource.all).toHaveLength(1)
    expect(asks()).toBe(1)
    const before = syncs.length
    FakeSource.all[0]?.up()
    FakeSource.all[0]?.emit('wake', { k: 'message', c: 'c9', a: 'ravi' })
    expect(bus.log.filter((n) => n.type === 'wake')).toEqual([{ type: 'wake', data: { k: 'message', c: 'c9', a: 'ravi' } }])
    await vi.advanceTimersByTimeAsync(500)
    expect(syncs.length - before).toBe(2)
    first()
    await settle()
    expect(asks()).toBe(2)
    expect(FakeSource.all).toHaveLength(2)
    expect(FakeSource.all[0]?.readyState).toBe(FakeSource.CLOSED)
    expect(leads()).toBe(true)
    const handed = syncs.length
    FakeSource.all[1]?.up()
    FakeSource.all[1]?.emit('wake', { k: 'message', c: 'c9', a: 'ravi' })
    await vi.advanceTimersByTimeAsync(500)
    expect(syncs.length - handed).toBe(1)
  })

  it('stops leading while another tab holds the focus', async () => {
    start()
    await settle()
    const other = new FakeChannel()
    other.postMessage({ type: 'focus', data: { a: 'tab-b' } })
    expect(leads()).toBe(false)
    other.postMessage({ type: 'blur', data: { a: 'tab-b' } })
    expect(leads()).toBe(true)
  })
})
