import type { QueryClient } from '@tanstack/react-query'
import { createStore } from '@/shared/lib/store'
import * as api from './chat.api'
import { setChatBadge } from './chatBadge'
import { heldSeq, mergeRows, rowsOf, same, threadOf, upsertConvs, type Seen, type Thread } from './chat.map'

export type Key = readonly [string, string, string]

export interface Live {
  qc: QueryClient
  key: Key
  me: string
}

export interface Convs {
  cursor: string | null
  list: api.WireConv[]
}

const OPEN_MAX = 10
const PRESENCE_MAX = 200
const ORDER_FRESH_MS = 30_000

export const tick = createStore(0)
const opened = new Map<string, number>()
const recent: string[] = []
const loading = new Map<string, Promise<boolean>>()
export const broken = new Set<string>()
const expected = new Map<string, number>()
export const reading = new Map<string, number>()
const asked = new Set<string>()
const due = new Set<string>()
let stale = false
let batch: string[] | null = null
let live: Live | null = null
let owner = ''
let syncing: Promise<void> | null = null
let again = false

export const K = (k: Key) => ({
  convs: [...k, 'convs'],
  people: [...k, 'people'],
  msgs: (id: string) => [...k, 'msgs', id],
  members: (id: string) => [...k, 'members', id],
  seen: (id: string) => [...k, 'seen', id],
  presence: [...k, 'presence'],
  orders: [...k, 'order'],
  order: (id: string) => [...k, 'order', id],
})

const listOf = (l: Live): api.WireConv[] => l.qc.getQueryData<Convs>(K(l.key).convs)?.list ?? []

export const setList = (l: Live, fn: (list: api.WireConv[]) => api.WireConv[]) =>
  l.qc.setQueryData<Convs>(K(l.key).convs, (c) => ({ cursor: c?.cursor ?? null, list: fn(c?.list ?? []) }))

function touch(id: string): void {
  const at = recent.indexOf(id)
  if (at >= 0) recent.splice(at, 1)
  recent.unshift(id)
  for (const old of recent.splice(OPEN_MAX)) {
    if (opened.has(old)) recent.push(old)
    else live?.qc.removeQueries({ queryKey: K(live.key).msgs(old), exact: true })
  }
}

export function drop(l: Live, ids: readonly string[]): void {
  const k = K(l.key)
  for (const id of ids) {
    for (const set of [expected, reading, broken]) set.delete(id)
    for (const key of [k.msgs(id), k.members(id), k.seen(id)]) l.qc.removeQueries({ queryKey: key, exact: true })
    const at = recent.indexOf(id)
    if (at >= 0) recent.splice(at, 1)
  }
}

function loadPages(l: Live, id: string, pages: number): Promise<boolean> {
  const busy = loading.get(id)
  if (busy) return busy.then((ok) => ok && loadPages(l, id, pages))
  const key = K(l.key).msgs(id)
  const t = l.qc.getQueryData<Thread>(key)
  if (t && (t.pages.length >= pages || !t.pages.at(-1)?.more)) return Promise.resolve(true)
  const before = t?.pages.at(-1)?.messages.find((r) => !r.pending)?.seq
  broken.delete(id)
  const job = api.fetchPage(id, before).then(
    (page) => {
      if (live !== l) return false
      l.qc.setQueryData<Thread>(key, (cur) => (cur ? { pages: [...cur.pages, page], pageParams: [...cur.pageParams, before ?? null] } : threadOf(page)))
      if (!t) void sync()
      return true
    },
    () => {
      broken.add(id)
      tick.update((n) => n + 1)
      return false
    },
  )
  loading.set(id, job)
  tick.update((n) => n + 1)
  return job.finally(() => loading.delete(id)).then((ok) => ok && loadPages(l, id, pages))
}

export function loadOrder(l: Live, id: string): api.WireOrderThread | undefined {
  const key = K(l.key).order(id)
  if (l.qc.getQueryState(key)?.status !== 'error') void l.qc.fetchQuery({ queryKey: key, queryFn: () => api.fetchOrderThread(id), staleTime: ORDER_FRESH_MS }).catch(() => undefined)
  return l.qc.getQueryData<api.WireOrderThread>(key)
}

export async function loadMembers(l: Live, id: string, fresh: boolean): Promise<void> {
  const key = K(l.key).members(id)
  if (!fresh && l.qc.getQueryData(key)) return
  const people = await api.fetchMembers(id).catch(() => null)
  if (people && live === l) l.qc.setQueryData(key, people)
}

export async function loadSeen(l: Live, id: string, fresh: boolean): Promise<void> {
  const last = listOf(l).find((c) => c.id === id)?.last_message
  if (!last || last.author_id !== l.me || last.removed) return
  const key = K(l.key).seen(id)
  if (!fresh && l.qc.getQueryData<Seen>(key)?.seq === last.seq) return
  const out = await api.fetchSeen(id, last.seq).catch(() => null)
  if (out && live === l) l.qc.setQueryData<Seen>(key, { seq: last.seq, ids: out.seen.map((p) => p.account_id) })
}

async function loadPresence(l: Live, ids: readonly string[]): Promise<void> {
  for (let i = 0; i < ids.length; i += PRESENCE_MAX) {
    const part = ids.slice(i, i + PRESENCE_MAX)
    const out = await api.fetchPresence(part).catch(() => null)
    if (live !== l) return
    if (!out) for (const id of part) asked.delete(id)
    else l.qc.setQueryData<Record<string, api.WirePresence>>(K(l.key).presence, (cur) => ({ ...cur, ...Object.fromEntries(out.map((p) => [p.account_id, p])) }))
  }
}

export function want(l: Live, id: string): void {
  if (asked.has(id)) return
  asked.add(id)
  if (batch) return void batch.push(id)
  const ids = (batch = [id])
  queueMicrotask(() => {
    batch = null
    void loadPresence(l, ids)
  })
}

export function watch(id: string, pages: number): () => void {
  const first = !opened.has(id)
  opened.set(id, (opened.get(id) ?? 0) + 1)
  touch(id)
  if (live) {
    void loadPages(live, id, pages)
    if (first) void loadMembers(live, id, false).then(() => live && loadSeen(live, id, true))
  }
  return () => {
    const n = (opened.get(id) ?? 1) - 1
    if (n > 0) opened.set(id, n)
    else opened.delete(id)
  }
}

export const isOpen = (id: string): boolean => opened.has(id)

async function refetch(l: Live, id: string): Promise<void> {
  const key = K(l.key).msgs(id)
  if (!l.qc.getQueryData<Thread>(key)) return
  const page = await api.fetchPage(id).catch(() => null)
  if (page && live === l) l.qc.setQueryData<Thread>(key, (t) => threadOf(page, rowsOf(t).filter((r) => r.pending && !page.messages.some((x) => same(x, r)))))
}

async function pull(l: Live): Promise<void> {
  const k = K(l.key)
  const cursor = l.qc.getQueryData<Convs>(k.convs)?.cursor ?? null
  const held = recent.slice(0, OPEN_MAX).flatMap((id) => {
    const t = l.qc.getQueryData<Thread>(k.msgs(id))
    return t ? [[id, heldSeq(t)] as const] : []
  })
  const out = await api.fetchSync(cursor, held.map(([id, seq]) => `${id}:${seq}`))
  if (live !== l) return
  l.qc.setQueryData<Convs>(k.convs, (c) => ({ cursor: out.cursor, list: cursor ? upsertConvs(c?.list ?? [], out.conversations, out.gone) : out.conversations }))
  drop(l, out.gone)
  if (cursor && out.reset) for (const id of recent) void refetch(l, id)
  else
    for (const [id, seq] of held) {
      const rows = out.messages[id]
      if (rows?.length) l.qc.setQueryData<Thread>(k.msgs(id), (t) => t && mergeRows(t, rows, seq))
    }
  for (const id of opened.keys()) {
    if (!listOf(l).some((c) => c.id === id)) continue
    void loadMembers(l, id, false)
    void loadSeen(l, id, false)
  }
  freshen()
}

export function freshen(): void {
  const l = live
  if (!l) return
  const fresh = stale ? [...asked] : [...due].filter((id) => asked.has(id))
  stale = false
  due.clear()
  if (fresh.length) void loadPresence(l, fresh)
}

export function sync(): Promise<void> {
  if (syncing) {
    again = true
    return syncing
  }
  const l = live
  if (!l) return Promise.resolve()
  syncing = pull(l)
    .catch(() => undefined)
    .finally(() => {
      syncing = null
      if (again) {
        again = false
        void sync()
      }
    })
  return syncing
}

export const expect = (id: string, by = 1): void => void expected.set(id, Math.max(0, (expected.get(id) ?? 0) + by))

export function heard(kind?: string, id?: string, actor?: string): boolean {
  const l = live
  if (kind === 'presence') {
    if (actor) due.add(actor)
    else stale = true
    return true
  }
  if (!l || !id) return true
  if (kind === 'message' && actor === l.me && (expected.get(id) ?? 0) > 0) {
    expected.set(id, (expected.get(id) ?? 1) - 1)
    return false
  }
  const k = K(l.key)
  if (kind === 'member') l.qc.removeQueries({ queryKey: k.members(id), exact: true })
  void l.qc.refetchQueries({ queryKey: k.orders, predicate: (q) => kind === 'member' || (q.state.data as api.WireOrderThread | undefined)?.conversation_id === id }).catch(() => undefined)
  if (kind === 'read') l.qc.removeQueries({ queryKey: k.seen(id), exact: true })
  return true
}

export async function unreadOnce(): Promise<void> {
  const l = live
  if (!l || l.qc.getQueryData(K(l.key).convs)) return
  const out = await api.fetchUnread().catch(() => null)
  if (out && live === l && !l.qc.getQueryData(K(l.key).convs)) setChatBadge(out)
}

export const probe = (): Promise<unknown> => api.fetchUnread().catch(() => null)

export function connect(qc: QueryClient, key: Key, me: string): () => void {
  qc.setQueryDefaults(['chat'], { gcTime: Infinity, staleTime: Infinity })
  qc.removeQueries({ predicate: (q) => q.queryKey[0] === 'chat' && (q.queryKey[1] !== key[1] || q.queryKey[2] !== key[2]) })
  const l: Live = { qc, key, me }
  if (owner !== key.join()) for (const set of [expected, reading, broken, asked, due]) set.clear()
  owner = key.join()
  live = l
  let queued = false
  const off = qc.getQueryCache().subscribe((e) => {
    if (e.query.queryKey[0] !== 'chat' || queued) return
    queued = true
    queueMicrotask(() => {
      queued = false
      tick.update((n) => n + 1)
    })
  })
  void qc.fetchQuery({ queryKey: K(key).people, queryFn: api.fetchPeople }).catch(() => undefined)
  for (const id of opened.keys()) {
    void loadPages(l, id, 1)
    void loadMembers(l, id, false).then(() => loadSeen(l, id, true))
  }
  return () => {
    off()
    if (live === l) live = null
  }
}
