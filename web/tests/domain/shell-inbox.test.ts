import { describe, expect, it } from 'vitest'
import type { Alert } from '@/domain/alerts/alerts'
import { currentInbox, inboxOf, markAllRead, markRead, noteSeen } from '@/domain/notifications/seedInbox'

const at = new Date(2026, 7, 3, 17, 30)
const later = new Date(2026, 7, 3, 18, 5)
const past: Alert = { k: 'past-due', sev: 'bad', t: '3 orders past due', d: 'The client is already owed an explanation', go: 'orders' }
const links: Alert = { k: 'broken-links', sev: 'bad', t: '5 county links not working', d: 'Cambria and others', go: 'linkcheck', at: new Date(2026, 7, 1, 9, 0) }

describe('the bell on seed data', () => {
  it('counts every alert as unread until it is opened', () => {
    noteSeen([past, links], at)
    const inbox = inboxOf([past, links], currentInbox())
    expect(inbox.unread).toBe(2)
    expect(inbox.items.map((i) => i.unread)).toEqual([true, true])
  })

  it('dates an alert by when it arose, or else by when the bell first saw it', () => {
    noteSeen([past, links], at)
    noteSeen([past, links], later)
    const [first, second] = inboxOf([past, links], currentInbox()).items
    expect(first?.since).toEqual(at)
    expect(second?.since).toEqual(links.at)
  })

  it('marks one read, and all of them read', () => {
    noteSeen([past, links], at)
    markRead(past)
    expect(inboxOf([past, links], currentInbox()).unread).toBe(1)
    markAllRead([past, links])
    expect(inboxOf([past, links], currentInbox()).unread).toBe(0)
  })

  it('raises an alert again when what it says changes', () => {
    noteSeen([past], at)
    markRead(past)
    const worse = { ...past, t: '4 orders past due' }
    noteSeen([worse], later)
    const inbox = inboxOf([worse], currentInbox())
    expect(inbox.unread).toBe(1)
    expect(inbox.items[0]?.since).toEqual(later)
  })
})
