import { LEADS, STALE_BAD, STALE_WARN } from '@/data/business'
import { daysSince } from '@/shared/lib/format'
import { useStore } from '@/shared/lib/store'
import { persistedStore } from '@/shared/lib/persisted'
import { currentLeadBook } from './leadBook'
import type { Lead } from '@/data/types'

export const leadStore = persistedStore<Lead[]>('leads', LEADS)

export const currentLeads = (): Lead[] => leadStore.get()
export const useLeads = (): Lead[] => useStore(leadStore)
export const leadById = (id: string, leads: readonly Lead[] = currentLeads()): Lead | undefined =>
  leads.find((l) => l.id === id)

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
