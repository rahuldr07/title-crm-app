import { describe, expect, it } from 'vitest'
import { bellLabel, noticeFrom, preferenceChange, routeOfLink } from '@/domain/notifications/notifications.map'
import type { WireNotification, WirePreference } from '@/domain/notifications/notifications.api'

const wire = (over: Partial<WireNotification> = {}): WireNotification => ({
  id: 'n1',
  kind: 'order_breached',
  title: '2 orders past due',
  body: 'ORD-1, ORD-2',
  link: '/orders',
  read_at: null,
  created_at: '2026-10-14T09:30:00Z',
  ...over,
})

describe('a notification from the server', () => {
  it('is unread until the server says when it was read', () => {
    expect(noticeFrom(wire()).unread).toBe(true)
    expect(noticeFrom(wire({ read_at: '2026-10-14T10:00:00Z' })).unread).toBe(false)
  })

  it('shows its time in India time, with the zone', () => {
    expect(noticeFrom(wire()).when).toBe('10/14/2026 3:00 PM IST')
  })

  it('goes to the first segment of its link, and nowhere for a link that is not ours', () => {
    expect(routeOfLink('/linkcheck')).toBe('linkcheck')
    expect(routeOfLink('/orders/ORD-1?x=1')).toBe('orders')
    expect(routeOfLink('//evil.example')).toBeNull()
    expect(routeOfLink('https://evil.example')).toBeNull()
    expect(routeOfLink(null)).toBeNull()
  })
})

describe('preferences', () => {
  const list: WirePreference[] = [
    { kind: 'link_check_failed', label: 'a', in_app: true, email: false },
    { kind: 'lead_follow_up', label: 'b', in_app: true, email: true },
  ]

  it('sends every kind and changes only the one channel asked for', () => {
    expect(preferenceChange(list, 'link_check_failed', 'email', true)).toEqual([
      { kind: 'link_check_failed', in_app: true, email: true },
      { kind: 'lead_follow_up', in_app: true, email: true },
    ])
    expect(preferenceChange(list, 'lead_follow_up', 'in_app', false)[1]).toEqual({ kind: 'lead_follow_up', in_app: false, email: true })
  })
})

describe('the bell', () => {
  it('names unread messages and alerts that need attention', () => {
    expect(bellLabel(0, 0)).toBe('Notifications — nothing outstanding')
    expect(bellLabel(3, 0)).toBe('Notifications — 3 unread')
    expect(bellLabel(0, 2)).toBe('Notifications — 2 need attention')
    expect(bellLabel(3, 2)).toBe('Notifications — 3 unread, 2 need attention')
  })
})
