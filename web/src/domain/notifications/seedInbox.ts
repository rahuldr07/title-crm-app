import type { Alert } from '@/domain/alerts/alerts'
import { useStore } from '@/shared/lib/store'
import { persistedStore } from '@/shared/lib/persisted'

interface Inbox {
  seen: Record<string, Date>
  read: readonly string[]
}

export interface InboxItem extends Alert {
  since: Date
  unread: boolean
}

const store = persistedStore<Inbox>('inbox', { seen: {}, read: [] })

const sign = (a: Alert) => `${a.k}:${a.t}`

export const currentInbox = (): Inbox => store.get()

export const useInbox = (): Inbox => useStore(store)

export function noteSeen(alerts: readonly Alert[], at: Date): void {
  const fresh = alerts.map(sign).filter((s) => !store.get().seen[s])
  if (!fresh.length) return
  store.update((i) => ({ ...i, seen: { ...i.seen, ...Object.fromEntries(fresh.map((s) => [s, at])) } }))
}

export const markRead = (a: Alert): void => markAllRead([a])

export function markAllRead(alerts: readonly Alert[]): void {
  store.update((i) => ({ ...i, read: [...new Set([...i.read, ...alerts.map(sign)])] }))
}

export function inboxOf(alerts: readonly Alert[], inbox: Inbox): { items: InboxItem[]; unread: number } {
  const items = alerts.map((a) => ({ ...a, since: a.at ?? inbox.seen[sign(a)] ?? new Date(0), unread: !inbox.read.includes(sign(a)) }))
  return { items, unread: items.filter((i) => i.unread).length }
}
