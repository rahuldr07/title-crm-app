import type { Client, Lead } from '@/data/types'
import type { FeedEntry } from '@/shared/ui/ActivityFeed'
import { daysSince, fmtDate, fmtDT, TZ } from '@/shared/lib/format'
import { whoName } from '@/domain/people/roster'
import { etWall } from '@/domain/orders/orders.map'
import type { WireLeadDetail } from '@/domain/leads/leads.api'
import { agoText } from '@/features/business/clients/leadAgo'

type Note = Lead['notes'][number]

const SMALL = new Set(['of', 'and', 'the'])

export const codeOf = (co: string): string =>
  co
    .split(/[^A-Za-z0-9]+/)
    .filter((w) => w && !SMALL.has(w.toLowerCase()))
    .map((w) => w[0])
    .join('')
    .toUpperCase()
    .slice(0, 6)

export const clientDraft = (lead: Lead): Partial<Client> => {
  const main = lead.contacts.find((c) => c.main) ?? lead.contacts[0]
  return { n: lead.co, dn: codeOf(lead.co), e: main?.e ?? '', p: main?.p ?? '', deal: lead.deal }
}

export const seedFeed = (notes: readonly Note[]): FeedEntry[] =>
  [...notes]
    .sort((a, b) => b.at.getTime() - a.at.getTime())
    .map((n, i) => ({ id: `${n.at.getTime()}-${i}`, who: whoName(n.w ?? n.who ?? '') || null, text: 'added a note', quote: n.t, when: `${fmtDate(n.at)} · ${agoText(daysSince(n.at))}`, kind: 'note' }))

export const serverFeed = (acts: WireLeadDetail['activities'], name: (id: string) => string): FeedEntry[] =>
  acts.map((a) => ({ id: a.id, who: a.created_by_id ? name(a.created_by_id) : null, text: a.kind === 'note' ? 'added a note' : `logged ${a.kind === 'email' ? 'an' : 'a'} ${a.kind}`, quote: a.summary, when: `${fmtDT(etWall(a.occurred_at))} ${TZ}`, kind: 'note' }))
