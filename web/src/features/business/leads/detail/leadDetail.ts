import type { Client, Lead } from '@/data/types'

type Note = Lead['notes'][number]

export const newestFirst = (notes: Note[]): Note[] => [...notes].sort((a, b) => b.at.getTime() - a.at.getTime())

export const firstContact = (notes: Note[]): Date | null =>
  notes.reduce<Date | null>((m, n) => (m === null || n.at < m ? n.at : m), null)

export const clientDraft = (lead: Lead): Partial<Client> => {
  const main = lead.contacts.find((c) => c.main) ?? lead.contacts[0]
  return { n: lead.co, e: main?.e ?? '', p: main?.p ?? '', deal: lead.deal }
}

export const agoText = (days: number): string => (days <= 0 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago`)
