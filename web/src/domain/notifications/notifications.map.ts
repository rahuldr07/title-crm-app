import { istStamp } from '@/shared/lib/ist'
import type { NotificationKind, PreferenceBody, WireNotification, WirePreference } from './notifications.api'

export interface NoticeView {
  id: string
  kind: NotificationKind
  title: string
  body: string
  go: string | null
  unread: boolean
  when: string
}

export const routeOfLink = (link: string | null): string | null => {
  if (!link) return null
  const path = link.split(/[?#]/)[0] ?? ''
  if (!path.startsWith('/') || path.startsWith('//') || path.includes('\\')) return null
  const first = path.split('/').filter(Boolean)[0]
  return first ?? null
}

export const noticeFrom = (w: WireNotification): NoticeView => ({
  id: w.id,
  kind: w.kind,
  title: w.title,
  body: w.body,
  go: routeOfLink(w.link),
  unread: w.read_at === null,
  when: istStamp(w.created_at),
})

export const KIND_ICON: Record<NotificationKind, string> = {
  link_check_failed: '⚑',
  order_breached: '◷',
  lead_follow_up: '◎',
  security_alert: '⚿',
}

export function preferenceChange(list: readonly WirePreference[], kind: NotificationKind, channel: 'in_app' | 'email', on: boolean): PreferenceBody[] {
  return list.map((p) => ({ kind: p.kind, in_app: p.kind === kind && channel === 'in_app' ? on : p.in_app, email: p.kind === kind && channel === 'email' ? on : p.email }))
}

export const bellLabel = (unread: number, alerts: number): string => {
  if (unread && alerts) return `Notifications — ${unread} unread, ${alerts} need attention`
  if (unread) return `Notifications — ${unread} unread`
  if (alerts) return `Notifications — ${alerts} need attention`
  return 'Notifications — nothing outstanding'
}
