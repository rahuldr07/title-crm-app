import type { Client, Lead } from '@/data/types'

type Note = Lead['notes'][number]

export const newestFirst = (notes: Note[]): Note[] => [...notes].sort((a, b) => b.at.getTime() - a.at.getTime())

export const firstContact = (notes: Note[]): Date | null =>
  notes.reduce<Date | null>((m, n) => (m === null || n.at < m ? n.at : m), null)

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
