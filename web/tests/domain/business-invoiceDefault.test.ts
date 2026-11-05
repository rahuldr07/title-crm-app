import { describe, expect, it } from 'vitest'
import { CLIENTS } from '@/data/catalog'
import { invoicesNow } from '@/domain/invoices/invoices'
import { billableFirst, dateFix, dateWhy, issueWhy } from '@/shared/editors/invoices/billableFirst'
import { must } from './must'

const all = () => invoicesNow(CLIENTS)
const client = (n: string) => must(CLIENTS.find((c) => c.n === n), n)
const fresh = { ...client('MGR'), n: 'Acme Title', orders: 4 }

describe('the client a new invoice opens on', () => {
  it('skips a client with unbilled orders but every month invoiced, for one with a month open', () => {
    expect(billableFirst([client('NTC'), fresh], all(), '')?.n).toBe('Acme Title')
  })

  it('falls back to a client with unbilled orders when no month is open anywhere', () => {
    expect(billableFirst(CLIENTS, all(), '')?.n).toBe('NTC')
  })

  it('keeps the client asked for', () => {
    expect(billableFirst(CLIENTS, all(), 'MGR')?.n).toBe('MGR')
  })
})

describe('why Issue invoice is off', () => {
  it('is off when the client has nothing unbilled', () => {
    expect(issueWhy({ ...fresh, orders: 0 }, all())).toBe('Acme Title has no unbilled orders.')
  })

  it('stays on when every recent month is invoiced, since earlier work can still be dated', () => {
    expect(issueWhy(client('NTC'), all())).toBeNull()
  })
})

describe('what the empty Issued date says', () => {
  it('names the full calendar and the way out, not the date format', () => {
    expect(dateWhy(client('NTC'), all())).toBe(
      'NTC has an invoice for every month from Mar 2026 to Aug 2026, so nothing is left to invoice until Sep 2026 begins. To bill earlier work, date it before Mar 2026.',
    )
  })

  it('is nothing for a client with a month open', () => {
    expect(dateWhy(fresh, all())).toBeNull()
  })
})

describe('the error under an empty Issued date', () => {
  it('says which days are still open', () => {
    expect(dateFix(client('NTC'), all())).toBe('Choose a day before Mar 2026: every month since has an invoice.')
  })

  it('is nothing for a client with a month open', () => {
    expect(dateFix(fresh, all())).toBeNull()
  })
})
