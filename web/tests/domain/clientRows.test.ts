import { describe, expect, it } from 'vitest'
import { CLIENTS } from '@/data/catalog'
import type { Client, Lead } from '@/data/types'
import { clientRows, inView, type ClientView } from '@/features/business/clients/clientRows'
import { must } from './must'

const TODAY = new Date(2026, 7, 3, 12)
const daysAgo = (n: number) => new Date(TODAY.getTime() - n * 86400000)
const client = (over: Partial<Client>): Client => ({ ...must(CLIENTS[0], 'a client'), ...over })
const lead = (id: string, st: Lead['st'], age: number, over: Partial<Lead> = {}): Lead => ({
  id,
  co: `Prospect ${id}`,
  loc: 'Houston, TX',
  st,
  own: 'hw',
  contacts: [],
  notes: [{ w: 'hw', at: daysAgo(age), t: 'Called.' }],
  ...over,
})

const LEADS = [
  lead('fresh', 'contacted', 2),
  lead('quiet', 'interested', 20),
  lead('cold', 'new', 40),
  lead('flagged', 'contacted', 1, { flag: true }),
  lead('lost', 'lost', 60, { flag: true }),
  lead('won', 'won', 5, { client: 'ACME' }),
]
const rows = clientRows([client({ n: 'ACME', active: true }), client({ n: 'OLD', active: false })], LEADS, TODAY)
const names = (view: ClientView) => rows.filter((r) => inView(r, view)).map((r) => r.name)

describe('the Clients list', () => {
  it('lists the clients, then the prospects, leaving out a won lead that is a client now', () => {
    expect(rows.map((r) => r.kind)).toEqual(['client', 'client', 'prospect', 'prospect', 'prospect', 'prospect', 'prospect'])
    expect(rows.some((r) => r.key === 'l:won')).toBe(false)
  })

  it('puts the prospects needing a follow-up first, the longest untouched on top', () => {
    expect(rows.filter((r) => r.kind === 'prospect').map((r) => r.key)).toEqual(['l:cold', 'l:quiet', 'l:flagged', 'l:lost', 'l:fresh'])
  })

  it('follows up a prospect flagged by hand or quiet for two weeks, never a lost one', () => {
    expect(rows.filter((r) => r.follow).map((r) => r.key)).toEqual(['l:cold', 'l:quiet', 'l:flagged'])
  })

  it('turns a quiet prospect amber at two weeks and red at a month, and leaves a closed one alone', () => {
    const tone = (key: string) => rows.find((r) => r.key === key)?.tone
    expect([tone('l:fresh'), tone('l:quiet'), tone('l:cold'), tone('l:lost')]).toEqual(['ok', 'warn', 'bad', 'ok'])
  })
})

describe('the Clients views', () => {
  it('show active clients and open prospects under All, and only active clients under Clients', () => {
    expect(names('all')).toEqual(['ACME', 'Prospect cold', 'Prospect quiet', 'Prospect flagged', 'Prospect fresh'])
    expect(names('clients')).toEqual(['ACME'])
  })

  it('keep a lost prospect to Lost alone, and an inactive client to Inactive', () => {
    expect(names('prospects')).toEqual(['Prospect cold', 'Prospect quiet', 'Prospect flagged', 'Prospect fresh'])
    expect(names('lost')).toEqual(['Prospect lost'])
    expect(names('inactive')).toEqual(['OLD'])
    expect(names('follow')).toEqual(['Prospect cold', 'Prospect quiet', 'Prospect flagged'])
  })
})
