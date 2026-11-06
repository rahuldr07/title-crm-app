import { LSTATUS } from '@/data/budget'
import { labelOf } from '@/shared/lib/format'
import { now } from '@/shared/lib/clock'
import { refusal, type Actor, type Saved } from '@/domain/auth/permissions'
import { saveClient } from '@/domain/company/clients'
import type { Client, Lead } from '@/data/types'
import type { MoveResult } from '@/shared/lib/kanban'
import { currentLeads, leadById, leadStore } from './leads'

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
  if (lead.st === 'lost' && !lead.lost?.trim()) return { id: null, refused: `Say why ${lead.co} was lost, so the reason is on record.` }
  const id = nextLeadId()
  leadStore.update((all) => [{ ...lead, id }, ...all])
  return { id, refused: null }
}

export function updateLead(actor: Actor, id: string, fn: (l: Lead) => Lead): string | null {
  const refused = leadRefusal(actor)
  if (refused) return refused
  const before = leadById(id)
  if (!before) return 'That lead is no longer in the book.'
  const next = fn(before)
  if (next.st === 'lost' && before.st !== 'lost' && !next.lost?.trim()) return `Say why ${before.co} was lost, so the reason is on record.`
  const kept = next.st === 'lost' ? next : { ...next, lost: undefined }
  leadStore.update((all) => all.map((l) => (l.id === id ? kept : l)))
  return null
}

export const losing = (who: string, reason: string) => (l: Lead): Lead => {
  const why = reason.trim()
  return { ...l, st: 'lost', flag: false, lost: why, notes: why ? [...l.notes, { w: who, at: now(), t: `Lost: ${why}` }] : l.notes }
}

export const loseLead = (actor: Actor, id: string, reason: string): string | null => updateLead(actor, id, losing(actor.id, reason))

export function moveLeadOnBoard(actor: Actor, id: string, st: Lead['st']): MoveResult {
  const before = leadById(id)
  const refused = updateLead(actor, id, (l) => ({ ...l, st, flag: ['won', 'lost'].includes(st) ? false : !!l.flag }))
  if (refused || !before) return refused
  return { undo: () => updateLead(actor, id, (l) => ({ ...l, st: before.st, flag: !!before.flag, ...(before.lost ? { lost: before.lost } : {}) })) }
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
  leadStore.update((all) => all.map((l) => (l.id === leadId ? { ...l, client: client.n } : l)))
  return null
}
