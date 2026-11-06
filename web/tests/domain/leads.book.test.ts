import { describe, expect, it } from 'vitest'
import { followUpCount, leadById } from '@/domain/leads/leads'
import { addLead, convertLead, updateLead } from '@/domain/leads/leadWrites'
import { currentClients } from '@/domain/company/clients'
import { LEADS } from '@/data/business'
import type { Client } from '@/data/types'
import { must } from './must'

const ADMIN = { id: 'hw', r: 'admin' }
const LEAD = { id: 'sk', r: 'lead' }

const fresh = {
  co: 'Lone Star Abstract',
  loc: 'Austin, TX',
  st: 'new' as const,
  own: 'hw',
  contacts: [{ n: 'Dana Ruiz', role: 'Orders', e: 'dana@lonestar.example', p: '' }],
  notes: [{ w: 'hw', at: new Date(2026, 7, 3), t: 'Met at the land title conference.' }],
}

describe('the lead book', () => {
  it('adds a lead to the book, never to the seed', () => {
    const seeded = LEADS.length
    const out = addLead(ADMIN, fresh)
    expect(out.refused).toBeNull()
    expect(leadById(must(out.id, 'the new id'))?.co).toBe('Lone Star Abstract')
    expect(LEADS.every((l) => leadById(l.id))).toBe(true)
    expect(LEADS).toHaveLength(seeded)
  })

  it('refuses someone without “pricing”, since a lead carries what a client is charged', () => {
    expect(addLead(LEAD, fresh).refused).toMatch(/needs permission to see pricing and invoices/)
    const first = must(LEADS[0], 'a lead')
    expect(updateLead(LEAD, first.id, (l) => ({ ...l, flag: true }))).toMatch(/needs permission to see pricing and invoices/)
  })

  it('edits a copy, so the seed record is untouched and the count follows', () => {
    const quiet = must(LEADS.find((l) => !l.flag && !['won', 'lost'].includes(l.st)), 'an unflagged open lead')
    const before = followUpCount()
    const wasFlag = quiet.flag
    expect(updateLead(ADMIN, quiet.id, (l) => ({ ...l, flag: true }))).toBeNull()
    expect(leadById(quiet.id)?.flag).toBe(true)
    expect(LEADS.find((l) => l.id === quiet.id)?.flag).toBe(wasFlag)
    expect(followUpCount()).toBeGreaterThanOrEqual(before)
  })
})

const clientOf = (n: string): Client => ({
  n,
  dn: n,
  orders: 0,
  inv: 0,
  total: 0,
  paid: 0,
  e: 'orders@example.com',
  p: '',
  terms: 'Net 30',
  active: true,
  deal: 450,
})

const won = (id: string) => expect(updateLead(ADMIN, id, (l) => ({ ...l, st: 'won' }))).toBeNull()

describe('turning a lead into a client', () => {
  it('refuses someone without “pricing” and adds no client', () => {
    const first = must(LEADS[0], 'a lead')
    won(first.id)
    const before = currentClients().length
    expect(convertLead(LEAD, first.id, clientOf(first.co))).toMatch(/^Turning a lead into a client needs permission to see pricing and invoices/)
    expect(currentClients()).toHaveLength(before)
    expect(leadById(first.id)?.client).toBeUndefined()
  })

  it('takes only a won lead, and says what the lead is instead', () => {
    const open = must(LEADS.find((l) => l.st === 'contacted'), 'a contacted lead')
    const before = currentClients().length
    expect(convertLead(ADMIN, open.id, clientOf(open.co))).toBe(
      `Only a won lead becomes a client — ${open.co} is contacted.`,
    )
    expect(currentClients()).toHaveLength(before)
  })

  it('makes the client and links the lead to it', () => {
    const first = must(LEADS[0], 'a lead')
    won(first.id)
    expect(convertLead(ADMIN, first.id, clientOf(first.co))).toBeNull()
    expect(currentClients().find((c) => c.n === first.co)?.deal).toBe(450)
    expect(leadById(first.id)?.client).toBe(first.co)
    expect(LEADS.find((l) => l.id === first.id)?.client).toBeUndefined()
  })

  it('refuses a lead that is already a client, naming that client', () => {
    const first = must(LEADS[0], 'a lead')
    won(first.id)
    expect(convertLead(ADMIN, first.id, clientOf(first.co))).toBeNull()
    const before = currentClients().length
    expect(convertLead(ADMIN, first.id, clientOf(`${first.co} II`))).toBe(`${first.co} is already the client ${first.co}.`)
    expect(currentClients()).toHaveLength(before)
  })
})
