import { LEADS, STALE_BAD, STALE_WARN } from '@/data/business'
import { LSTATUS } from '@/data/budget'
import { daysSince, labelOf } from '@/shared/lib/format'
import { useStore } from '@/shared/lib/store'
import { persistedStore } from '@/shared/lib/persisted'
import { refusal, type Actor, type Saved } from '@/domain/auth/permissions'
import { currentLeadBook } from './leadBook'
import { saveClient } from '@/domain/company/clients'
import type { Client, Lead } from '@/data/types'
import type { MoveResult } from '@/shared/lib/kanban'

const store = persistedStore<Lead[]>('leads', LEADS)

const currentLeads = (): Lead[] => store.get()
export const useLeads = (): Lead[] => useStore(store)
export const leadById = (id: string, leads: readonly Lead[] = currentLeads()): Lead | undefined =>
  leads.find((l) => l.id === id)

const LEAD_CAPABILITY = 'pricing'

const leadRefusal = (actor: Actor) => refusal(actor, LEAD_CAPABILITY, 'Changing a lead')

const nextLeadId = () => {
  let n = 1
  while (currentLeads().some((l) => l.id === `l${n}`)) n++
  return `l${n}`
}

export function addLead(actor: Actor, lead: Omit<Lead, 'id'>): Saved {
  const refused = leadRefusal(actor)
  if (refused) return { id: null, refused }
  const id = nextLeadId()
  store.update((all) => [{ ...lead, id }, ...all])
  return { id, refused: null }
}

export function updateLead(actor: Actor, id: string, fn: (l: Lead) => Lead): string | null {
  const refused = leadRefusal(actor)
  if (refused) return refused
  if (!leadById(id)) return 'That lead is no longer in the book.'
  store.update((all) => all.map((l) => (l.id === id ? fn(l) : l)))
  return null
}

export function moveLeadOnBoard(actor: Actor, id: string, st: Lead['st']): MoveResult {
  const before = leadById(id)
  const refused = updateLead(actor, id, (l) => ({ ...l, st, flag: ['won', 'lost'].includes(st) ? false : !!l.flag }))
  if (refused || !before) return refused
  return { undo: () => updateLead(actor, id, (l) => ({ ...l, st: before.st, flag: !!before.flag })) }
}

export function convertLead(actor: Actor, leadId: string, client: Client): string | null {
  const refused = refusal(actor, LEAD_CAPABILITY, 'Turning a lead into a client')
  if (refused) return refused
  const lead = leadById(leadId)
  if (!lead) return 'That lead is no longer in the book.'
  if (lead.st !== 'won') return `Only a won lead becomes a client — ${lead.co} is ${labelOf(LSTATUS, lead.st)[0].toLowerCase()}.`
  if (lead.client) return `${lead.co} is already the client ${lead.client}.`
  const unsaved = saveClient(actor, client)
  if (unsaved) return unsaved
  store.update((all) => all.map((l) => (l.id === leadId ? { ...l, client: client.n } : l)))
  return null
}

export const lastTouch = (l: Lead) =>
  l.notes.reduce((a, n) => (n.at > a ? n.at : a), l.notes[0]?.at ?? new Date(0))

export const leadAge = (l: Lead) => daysSince(lastTouch(l))

export const isStale = (l: Lead) =>
  !['won', 'lost', 'notnow'].includes(l.st) && leadAge(l) >= STALE_WARN

export type Staleness = 'ok' | 'warn' | 'bad'

export const staleness = (l: Lead): Staleness => {
  if (['won', 'lost', 'notnow'].includes(l.st)) return 'ok'
  const age = leadAge(l)
  return age >= STALE_BAD ? 'bad' : age >= STALE_WARN ? 'warn' : 'ok'
}

export const needsFollowUp = (l: Lead) => !['won', 'lost'].includes(l.st) && (l.flag || isStale(l))

export const followUpCount = (leads: readonly Lead[] = currentLeads()): number => {
  const book = currentLeadBook()
  return book.server && book.followUps !== null ? book.followUps : leads.filter(needsFollowUp).length
}

const SHARED_WORDS = new Set(['the', 'of', 'and', 'title', 'titles', 'abstract', 'abstracting', 'co', 'company', 'corp', 'corporation', 'inc', 'llc', 'llp', 'ltd', 'services', 'service', 'group', 'agency'])

const allWords = (s: string) => s.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean)

const nameWords = (s: string) => allWords(s).filter((w) => !SHARED_WORDS.has(w))

export function sameCompany(typed: string, name: string): boolean {
  if (typed.trim().length < 3) return false
  const a = nameWords(typed)
  const b = nameWords(name)
  if (!a.length || !b.length) return false
  if (Math.min(a.join('').length, b.join('').length) < 3) return allWords(typed).join(' ') === allWords(name).join(' ')
  if (a.join(' ') === b.join(' ')) return true
  return a.length < b.length && a.every((w, i) => w.length >= 4 && w === b[i])
}

export function nextFollowUp(l: Lead): string | null {
  if (['won', 'lost', 'notnow'].includes(l.st)) return null
  if (needsFollowUp(l)) return 'Follow up now'
  return `Follow up in ${STALE_WARN - leadAge(l)}d`
}
