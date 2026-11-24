import { useEffect, useRef } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useSession } from '@/domain/auth/SessionProvider'
import { useChatPanel } from './chatPanel'
import { connect, freshen, heard, isOpen, probe, sync, unreadOnce } from './chatCache'

interface Event {
  type: string
  data: { k?: string; c?: string; a?: string }
}

const LOCK = 'titlecrm.chat.leader'
const CHANNEL = 'titlecrm.chat'
const FOLD_MS = 500
const JITTER_MS = 2_000
const WATCHDOG_MS = 60_000
const CHECK_MS = 15_000
const SLOW_POLL_MS = 60_000
const RETRY_MAX_MS = 60_000
const CLAIM_MS = 45_000
const EVENTS = ['wake', 'resync', 'ping', 'close']

let leading = false
const focused = new Map<string, number>()

export const leads = (): boolean => leading && ![...focused.values()].some((at) => performance.now() - at < CLAIM_MS)

const here = (): boolean => document.visibilityState === 'visible' && document.hasFocus()

const parse = (raw: unknown): Event['data'] => {
  try {
    const d: unknown = JSON.parse(String(raw))
    return typeof d === 'object' && d !== null ? d : {}
  } catch {
    return {}
  }
}

export function run(panelOpen: () => boolean): () => void {
  let stopped = false
  let es: EventSource | null = null
  let fails = 0
  let last = performance.now()
  let polled = -Infinity
  let due = 0
  let fold: number | null = null
  let seen: number | null = null
  let retry: number | null = null
  let release: (() => void) | null = null
  const abort = new AbortController()
  const channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(CHANNEL)
  const tab = crypto.randomUUID()
  const claim = (on = here()) => channel?.postMessage({ type: on ? 'focus' : 'blur', data: { a: tab } })
  const bye = () => claim(false)

  const later = (ms: number) => {
    const at = performance.now() + ms
    if (fold !== null && due <= at) return
    window.clearTimeout(fold ?? undefined)
    due = at
    fold = window.setTimeout(() => {
      fold = null
      void sync()
    }, ms)
  }
  const handle = (e: Event) => {
    last = performance.now()
    if (e.type === 'wake' && e.data.k === 'presence') {
      heard('presence', undefined, e.data.a)
      seen ??= window.setTimeout(
        () => {
          seen = null
          freshen()
        },
        FOLD_MS + Math.random() * JITTER_MS,
      )
      return
    }
    if (e.type === 'resync') {
      heard('presence')
      later(0)
    }
    if (e.type !== 'wake' || !heard(e.data.k, e.data.c, e.data.a)) return
    later(!e.data.c || isOpen(e.data.c) ? FOLD_MS : FOLD_MS + Math.random() * JITTER_MS)
  }
  const open = () => {
    window.clearTimeout(retry ?? undefined)
    es?.close()
    if (stopped) return
    const source = new EventSource('/api/chat/stream', { withCredentials: true })
    es = source
    let up = false
    last = performance.now()
    source.onopen = () => {
      up = true
      fails = 0
      last = performance.now()
    }
    for (const type of EVENTS)
      source.addEventListener(type, (m: MessageEvent) => {
        const e = { type, data: parse(m.data) }
        channel?.postMessage(e)
        handle(e)
      })
    source.onerror = () => {
      if (!up) fails++
      up = false
      if (source.readyState !== EventSource.CLOSED) return
      void probe()
      retry = window.setTimeout(open, Math.min(RETRY_MAX_MS, 2_000 * 2 ** fails) + Math.random() * 2_000)
    }
  }
  const stale = () => performance.now() - last > WATCHDOG_MS
  const check = () => {
    if (here()) claim(true)
    if (release && es?.readyState === EventSource.OPEN && stale()) open()
    const down = release ? fails >= 2 : stale()
    if (down && (panelOpen() || performance.now() - polled >= SLOW_POLL_MS)) {
      polled = performance.now()
      void sync()
    }
  }
  const wake = () => {
    if (here()) focused.clear()
    claim()
    if (document.visibilityState !== 'visible') return
    if (release && (stale() || es?.readyState === EventSource.CLOSED)) open()
    check()
  }
  const online = () => {
    if (release) open()
    void sync()
  }

  if (channel)
    channel.onmessage = ({ data: e }: MessageEvent<Event>) => {
      if (e.type === 'ask') claim()
      else if (e.type === 'focus' && e.data.a) focused.set(e.data.a, performance.now())
      else if (e.type === 'blur' && e.data.a) focused.delete(e.data.a)
      else handle(e)
    }
  const timer = window.setInterval(check, CHECK_MS)
  window.addEventListener('online', online)
  document.addEventListener('visibilitychange', wake)
  window.addEventListener('focus', wake)
  window.addEventListener('blur', bye)
  window.addEventListener('pagehide', bye)
  claim()
  void unreadOnce()
  void sync()
  const lead = () =>
    new Promise<void>((resolve) => {
      if (stopped) return resolve()
      release = resolve
      leading = true
      channel?.postMessage({ type: 'ask', data: {} })
      open()
    })
  if (typeof navigator.locks === 'undefined') void lead()
  else navigator.locks.request(LOCK, { signal: abort.signal }, lead).catch(() => undefined)

  return () => {
    stopped = true
    if (release) leading = false
    focused.clear()
    bye()
    abort.abort()
    es?.close()
    release?.()
    channel?.close()
    window.clearInterval(timer)
    window.clearTimeout(fold ?? undefined)
    window.clearTimeout(seen ?? undefined)
    window.clearTimeout(retry ?? undefined)
    window.removeEventListener('online', online)
    document.removeEventListener('visibilitychange', wake)
    window.removeEventListener('focus', wake)
    window.removeEventListener('blur', bye)
    window.removeEventListener('pagehide', bye)
  }
}

export function useChatLive(): void {
  const { account, authState } = useSession()
  const qc = useQueryClient()
  const { open } = useChatPanel()
  const panel = useRef(open)
  const acct = account?.account_id
  const tenant = account?.tenant_id
  const on = authState === 'authenticated' && !!account?.capabilities.includes('chat.use')

  useEffect(() => {
    panel.current = open
  }, [open])

  useEffect(() => (acct && tenant ? connect(qc, ['chat', acct, tenant], acct) : undefined), [qc, acct, tenant])

  useEffect(() => (on ? run(() => panel.current) : undefined), [on, acct, tenant])
}
