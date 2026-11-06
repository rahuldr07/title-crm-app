import { describe, expect, it } from 'vitest'
import { CLIENTS } from '@/data/catalog'
import { invoicesNow } from '@/domain/invoices/invoices'
import { billableFirst, dateWhy, issueWhy } from '@/shared/editors/invoices/billableFirst'
import { must } from './must'

const all = () => invoicesNow(CLIENTS)
const client = (n: string) => must(CLIENTS.find((c) => c.n === n), n)
const fresh = { ...client('MGR'), n: 'Acme Title' }

describe('the client a new invoice opens on', () => {
  it('skips MGR, whose month is billed, for the first client with a month open and orders waiting', () => {
    expect(billableFirst(CLIENTS, all(), '')?.n).toBe('CSS')
  })

  it('keeps the client asked for', () => {
    expect(billableFirst(CLIENTS, all(), 'MGR')?.n).toBe('MGR')
  })
})

describe('why Issue invoice is off', () => {
  it('is off when the client has nothing delivered waiting', () => {
    expect(issueWhy(fresh, all())).toBe('Acme Title has no delivered orders waiting for an invoice.')
  })

  it('is off when every month is billed, and says so', () => {
    expect(issueWhy(client('MGR'), all())).toMatch(/^MGR has an invoice for every month/)
  })

  it('is on for a client with orders waiting and a month open', () => {
    expect(issueWhy(client('CSS'), all())).toBeNull()
  })
})

describe('what the empty Issued date says', () => {
  it('names the full calendar', () => {
    expect(dateWhy(client('MGR'), all())).toBe(
      'MGR has an invoice for every month from Mar 2026 to Aug 2026, so the 101 delivered since wait until Sep 2026 begins.',
    )
  })

  it('is nothing for a client with a month open', () => {
    expect(dateWhy(client('CSS'), all())).toBeNull()
  })
})
