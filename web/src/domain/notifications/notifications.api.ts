import { z } from 'zod/mini'
import { http } from '@/shared/lib/http/client'

const Kind = z.enum(['link_check_failed', 'order_breached', 'lead_follow_up'])

const Item = z.object({
  id: z.string(),
  kind: Kind,
  title: z.string(),
  body: z.string(),
  link: z.nullable(z.string()),
  read_at: z.nullable(z.string()),
  created_at: z.string(),
})

const Page = z.object({
  items: z.array(Item),
  unread_count: z.number(),
  next_before_at: z.nullable(z.string()),
  next_before_id: z.nullable(z.string()),
})

const Preference = z.object({ kind: Kind, label: z.string(), in_app: z.boolean(), email: z.boolean() })

export type NotificationKind = z.infer<typeof Kind>
export type WireNotification = z.infer<typeof Item>
export type WireNotificationPage = z.infer<typeof Page>
export type WirePreference = z.infer<typeof Preference>

export interface PreferenceBody {
  kind: NotificationKind
  in_app: boolean
  email: boolean
}

export const fetchUnread = () => http.get('/notifications/unread-count', { schema: z.object({ count: z.number() }), poll: true })

export const fetchNotifications = (cursor?: { before_at: string; before_id: string }) => {
  const q = new URLSearchParams({ limit: '50', ...(cursor ?? {}) })
  return http.get(`/notifications?${q.toString()}`, { schema: Page })
}

export const fetchPreferences = () => http.get('/notifications/preferences', { schema: z.array(Preference) })

export const changePreferences = (items: PreferenceBody[]) =>
  http.post('/notifications/preferences/change', { items }, { schema: z.array(Preference) })

export const markRead = (id: string) => http.post(`/notifications/${id}/read`, undefined, { schema: Item })

export const markAllRead = () => http.post('/notifications/read-all', undefined, { schema: z.object({ updated: z.number() }) })
