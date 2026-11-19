import { beforeEach, describe, expect, it } from 'vitest'
import { CLIENTS } from '@/data/catalog'
import { saveClient } from '@/domain/company/clients'
import { draftFor, invoicesNow } from '@/domain/invoices/invoices'
import { issueInvoice, issueProblem, sendInvoice, sendRefusal } from '@/domain/invoices/invoiceWrites'
import { now } from '@/shared/lib/clock'
import { must } from './must'
import { resetClock, setClock } from './clock'

const BILLING = { id: 'hw', r: 'admin' }
const LEAD = { id: 'sk', r: 'lead' }
const SEP = new Date(2026, 8, 3, 12)
const client = (n: string) => must(CLIENTS.find((c) => c.n === n), n)
const draft = (cl: string, issued = SEP) => ({ cl, issued })
const register = () => invoicesNow().map((i) => i.id)

beforeEach(() => setClock(() => SEP))

describe('issuing an invoice', () => {
  it('refuses anyone without “pricing” and writes nothing', () => {
    const before = register()
    expect(issueInvoice(LEAD, draft('NTC'))).toEqual({ id: null, refused: expect.stringMatching(/needs permission to see pricing and invoices/) })
    expect(register()).toEqual(before)
  })

  it('refuses a second invoice for the client and month, naming the one on file', () => {
    const { refused } = issueInvoice(BILLING, draft('MGR', new Date(2026, 7, 3)))
    expect(refused).toMatch(/^MGR already has INV-2026-0406 for Aug 2026/)
  })

  it('refuses a client with nothing delivered waiting', () => {
    expect(issueInvoice(BILLING, draft('NTC')).refused).toBeNull()
    expect(issueInvoice(BILLING, draft('NTC', new Date(2026, 7, 31))).refused).toBe('NTC has no delivered orders waiting for an invoice up to 08/31/2026.')
  })

  it('numbers it INV-<year>-<month> and two digits, one past the month’s last', () => {
    expect(issueInvoice(BILLING, draft('NTC'))).toMatchObject({ id: 'INV-2026-0901', refused: null })
    expect(issueInvoice(BILLING, draft('MGR'))).toMatchObject({ id: 'INV-2026-0902', refused: null })
    expect(invoicesNow().find((i) => i.id === 'INV-2026-0902')).toMatchObject({ cl: 'MGR', m: 'Sep 2026', paid: 0, st: 'open' })
  })
})

describe('what keeps a draft from being issued', () => {
  it('is nothing for a client with delivered orders waiting in a month under way', () => {
    expect(issueProblem(draft('NTC'))).toBeNull()
  })

  it('is a month not begun, a month already invoiced, or nothing to bill, each naming what to do', () => {
    expect(issueProblem(draft('NTC', new Date(2026, 9, 1)))).toMatch(/^Oct 2026 has not begun .* date it Sep 2026 or earlier\.$/)
    expect(issueProblem(draft('MGR', new Date(2026, 7, 3)))).toMatch(/^MGR already has INV-2026-0406 for Aug 2026 — record a payment against it, or choose another month\.$/)
    expect(issueInvoice(BILLING, draft('NTC')).refused).toBeNull()
    expect(issueProblem(draft('NTC', new Date(2026, 7, 31)))).toBe('NTC has no delivered orders waiting for an invoice up to 08/31/2026.')
  })
})

describe('the month an invoice is for', () => {
  const offer = (n: string) => draftFor(client(n), invoicesNow())

  it('refuses a month that has not begun, and says which month to date it in', () => {
    expect(issueInvoice(BILLING, draft('NTC', new Date(2026, 9, 1))).refused).toBe(
      'Oct 2026 has not begun — an invoice is for a month that has ended or is under way, so date it Sep 2026 or earlier.',
    )
    expect(register()).not.toContain('INV-2026-1001')
  })

  it('drafts today while the month under way has no invoice', () => {
    expect(offer('NTC')).toMatchObject({ issued: new Date(2026, 8, 3), why: null })
  })

  it('drafts the last day of the latest month with none, never a later month', () => {
    setClock(() => new Date(2026, 9, 3, 12))
    expect(issueInvoice(BILLING, draft('NTC', new Date(2026, 9, 3))).refused).toBeNull()
    expect(offer('NTC')).toMatchObject({ issued: new Date(2026, 8, 30), why: null })
  })

  it('says why nothing is left once every month has an invoice', () => {
    resetClock()
    expect(offer('MGR')).toMatchObject({ issued: null, why: expect.stringMatching(/^MGR has an invoice for every month from Mar 2026 to Aug 2026/) })
  })

  it('drafts today for a client with no invoices yet', () => {
    expect(draftFor({ ...client('MGR'), n: 'Acme Title' }, invoicesNow()).issued).toEqual(new Date(2026, 8, 3))
  })
})

describe('sending an invoice', () => {
  it('refuses anyone without “pricing”', () => {
    expect(sendInvoice(LEAD, 'INV-2026-0405')).toMatch(/needs permission to see pricing and invoices/)
  })

  it('refuses one already sent', () => {
    expect(sendInvoice(BILLING, 'INV-2026-0405')).toMatch(/^INV-2026-0405 was already sent on /)
  })

  it('refuses a client with no billing email, and says where to add one', () => {
    const { id } = issueInvoice(BILLING, draft('NTC'))
    expect(sendInvoice(BILLING, must(id, 'an issued invoice'))).toBe('NTC has no billing email — add one on the client first.')
  })

  it('records when a new invoice was sent, and then refuses sending it again', () => {
    expect(saveClient(BILLING, { ...client('MGR') }, 'MGR')).toBeNull()
    const id = must(issueInvoice(BILLING, draft('MGR')).id, 'an issued invoice')
    expect(invoicesNow().find((i) => i.id === id)?.sent).toBeUndefined()
    expect(sendInvoice(BILLING, id)).toBeNull()
    expect(invoicesNow().find((i) => i.id === id)?.sent).toEqual(now())
    expect(sendRefusal(BILLING, invoicesNow().find((i) => i.id === id))).toMatch(/was already sent/)
  })

  it('refuses an invoice that is not in the register', () => {
    expect(sendInvoice(BILLING, 'INV-2099-0101')).toBe('That invoice is not in the register.')
  })
})
