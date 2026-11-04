import { beforeEach, describe, expect, it } from 'vitest'
import { CLIENTS } from '@/data/catalog'
import { saveClient } from '@/domain/company/clients'
import { draftFor, invoicesNow } from '@/domain/invoices/invoices'
import { issueInvoice, sendInvoice, sendRefusal } from '@/domain/invoices/invoiceWrites'
import { now } from '@/shared/lib/clock'
import { must } from './must'
import { resetClock, setClock } from './clock'

const BILLING = { id: 'hw', r: 'admin' }
const LEAD = { id: 'sk', r: 'lead' }
const SEP = new Date(2026, 8, 3, 12)
const client = (n: string) => must(CLIENTS.find((c) => c.n === n), n)
const moreOrders = (n: string, extra: number) =>
  expect(saveClient(BILLING, { ...client(n), orders: (client(n).orders ?? 0) + extra }, n)).toBeNull()
const draft = (cl: string, orders = 1, amt = 100, issued = SEP) => ({ cl, issued, orders, amt })
const register = () => invoicesNow().map((i) => i.id)

beforeEach(() => setClock(() => SEP))

describe('issuing an invoice', () => {
  it('refuses anyone without “pricing” and writes nothing', () => {
    const before = register()
    expect(issueInvoice(LEAD, draft('NTC'))).toEqual({ id: null, refused: expect.stringMatching(/needs permission to see pricing and invoices/) })
    expect(register()).toEqual(before)
  })

  it('refuses a second invoice for the client and month, naming the one on file', () => {
    const { refused } = issueInvoice(BILLING, draft('NTC', 1, 100, new Date(2026, 7, 3)))
    expect(refused).toMatch(/^NTC already has INV-\S+ for Aug 2026/)
  })

  it('refuses fewer than one order', () => {
    expect(issueInvoice(BILLING, draft('NTC', 0)).refused).toBe('At least one order — NTC has 1 unbilled.')
  })

  it('refuses more orders than the client has unbilled', () => {
    expect(issueInvoice(BILLING, draft('NTC', 2)).refused).toBe('More orders than NTC has unbilled (1).')
  })

  it('refuses an amount of zero', () => {
    expect(issueInvoice(BILLING, draft('NTC', 1, 0)).refused).toBe('An invoice has to be above zero.')
  })

  it('numbers it INV-<year>-<month> and two digits, one past the month’s last', () => {
    moreOrders('MGR', 3)
    expect(issueInvoice(BILLING, draft('NTC'))).toEqual({ id: 'INV-2026-0901', refused: null })
    expect(issueInvoice(BILLING, draft('MGR', 3))).toEqual({ id: 'INV-2026-0902', refused: null })
    expect(invoicesNow().find((i) => i.id === 'INV-2026-0902')).toMatchObject({
      cl: 'MGR',
      m: 'Sep 2026',
      orders: 3,
      amt: 100,
      paid: 0,
      st: 'open',
    })
  })
})

describe('the month an invoice is for', () => {
  const offer = (n: string) => draftFor(client(n), invoicesNow())

  it('refuses a month that has not begun, and says which month to date it in', () => {
    expect(issueInvoice(BILLING, draft('NTC', 1, 100, new Date(2026, 9, 1))).refused).toBe(
      'Oct 2026 has not begun — an invoice is for a month that has ended or is under way, so date it Sep 2026 or earlier.',
    )
    expect(register()).not.toContain('INV-2026-1001')
  })

  it('takes the month under way', () => {
    expect(issueInvoice(BILLING, draft('NTC', 1, 100, new Date(2026, 8, 30))).refused).toBeNull()
  })

  it('drafts today while the month under way has no invoice', () => {
    expect(offer('NTC')).toMatchObject({ issued: new Date(2026, 8, 3), orders: 1, why: null })
  })

  it('drafts the last day of the latest month with none, never a later month', () => {
    setClock(() => new Date(2026, 9, 3, 12))
    expect(issueInvoice(BILLING, draft('NTC', 1, 100, new Date(2026, 9, 3))).refused).toBeNull()
    expect(offer('NTC')).toMatchObject({ issued: new Date(2026, 8, 30), why: null })
  })

  it('says why nothing is left once every month has an invoice', () => {
    resetClock()
    expect(offer('NTC')).toMatchObject({
      issued: null,
      why: 'NTC has an invoice for every month from Mar 2026 to Aug 2026, so nothing is left to invoice until Sep 2026 begins.',
    })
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
    expect(sendInvoice(BILLING, must(id, 'an issued invoice'))).toBe(
      'NTC has no billing email — add one on the client first.',
    )
  })

  it('records when a new invoice was sent, and then refuses sending it again', () => {
    moreOrders('MGR', 3)
    const id = must(issueInvoice(BILLING, draft('MGR', 3)).id, 'an issued invoice')
    const issued = must(invoicesNow().find((i) => i.id === id), id)
    expect(issued.sent).toBeUndefined()
    expect(sendInvoice(BILLING, id)).toBeNull()
    expect(invoicesNow().find((i) => i.id === id)?.sent).toEqual(now())
    expect(sendRefusal(BILLING, invoicesNow().find((i) => i.id === id))).toMatch(/was already sent/)
  })

  it('refuses an invoice that is not in the register', () => {
    expect(sendInvoice(BILLING, 'INV-2099-0101')).toBe('That invoice is not in the register.')
  })
})
