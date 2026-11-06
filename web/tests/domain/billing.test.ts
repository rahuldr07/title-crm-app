import { describe, expect, it } from 'vitest'
import { billableOrders, billingGlance, clientFigures, linesOf, linesTotal } from '@/domain/invoices/billing'
import { draftFor, invoicesNow } from '@/domain/invoices/invoices'
import { issueInvoice, recordPayment } from '@/domain/invoices/invoiceWrites'
import { ageTotal, ageing, bucketOf } from '@/domain/invoices/aging'
import { statementOf } from '@/domain/invoices/statement'
import { invoiceStore } from '@/domain/invoices/invoiceStore'
import { priceFor, setClientPrice, standardPrice } from '@/domain/clients/clientPrices'
import { currentClients } from '@/domain/company/clients'
import { now } from '@/shared/lib/clock'
import type { Invoice } from '@/data/types'
import { must } from './must'

const BILLING = { id: 'hw', r: 'admin' }
const LEAD = { id: 'sk', r: 'lead' }
const client = (n: string) => must(currentClients().find((c) => c.n === n), n)
const done = (id: string, cl: string, pr: string, fee: number, d: number) => ({ id, cl, pr, fee, done: true, sentAt: new Date(2026, 7, d, 12), due: new Date(2026, 7, d) })
const summary = (cl: string, d: number): Invoice => ({ id: `S-${d}`, cl, code: cl, m: 'Aug 2026', mi: 5, amt: 1, paid: 0, orders: 1, issued: new Date(2026, 7, d), st: 'open' })

describe('which delivered orders are billable', () => {
  const orders = [done('a', 'X', 'COS', 21, 1), done('b', 'X', 'COS', 21, 2), done('c', 'X', 'TOS', 29, 3), { ...done('d', 'X', 'COS', 21, 3), done: false }, done('e', 'Y', 'COS', 21, 2)]

  it('takes the client’s delivered orders and leaves out work still in the pipeline', () => {
    expect(billableOrders('X', [], null, orders).map((o) => o.id)).toEqual(['a', 'b', 'c'])
  })

  it('treats a seed invoice as covering what was delivered before the day it was issued', () => {
    expect(billableOrders('X', [summary('X', 2)], null, orders).map((o) => o.id)).toEqual(['b', 'c'])
  })

  it('leaves out the orders an invoice issued on screen names', () => {
    expect(billableOrders('X', [{ ...summary('X', 1), ids: ['b'] }], null, orders).map((o) => o.id)).toEqual(['a', 'c'])
  })

  it('stops at the end of the day the invoice is issued', () => {
    expect(billableOrders('X', [], new Date(2026, 7, 2), orders).map((o) => o.id)).toEqual(['a', 'b'])
  })
})

describe('an invoice’s lines', () => {
  it('groups by product and price, in catalogue order, and totals in cents', () => {
    const lines = linesOf([{ pr: 'TOS', fee: 29 }, { pr: 'COS', fee: 21 }, { pr: 'COS', fee: 21 }, { pr: 'COS', fee: 26.25 }])
    expect(lines).toEqual([
      { pr: 'COS', qty: 2, unit: 21, amt: 42 },
      { pr: 'COS', qty: 1, unit: 26.25, amt: 26.25 },
      { pr: 'TOS', qty: 1, unit: 29, amt: 29 },
    ])
    expect(linesTotal(lines)).toBe(97.25)
  })
})

describe('the seed on the pinned day', () => {
  it('has several clients with delivered orders waiting for an invoice and a month open to bill them', () => {
    const all = invoicesNow()
    const open = currentClients().filter((c) => draftFor(c, all).issued && draftFor(c, all).orders.length)
    expect(open.map((c) => c.n)).toEqual(['CSS', 'NJ', 'Morris James', 'NTC'])
  })

  it('drafts CSS for today with every waiting order, priced at each order’s fee', () => {
    const d = draftFor(client('CSS'), invoicesNow())
    expect(d.issued).toEqual(new Date(2026, 7, 3))
    expect(d.orders.length).toBe(72)
    expect(d.amt).toBe(linesTotal(d.lines))
    expect(d.amt).toBe(d.orders.reduce((a, o) => a + o.fee, 0))
  })

  it('says MGR’s August is billed and its newer deliveries wait for September', () => {
    expect(draftFor(client('MGR'), invoicesNow()).why).toBe(
      'MGR has an invoice for every month from Mar 2026 to Aug 2026, so the 101 delivered since wait until Sep 2026 begins.',
    )
  })
})

describe('issuing from delivered orders', () => {
  it('bills every waiting order up to the day, and the client then has none waiting', () => {
    const before = clientFigures(client('NJ'), invoicesNow())
    const saved = issueInvoice(BILLING, { cl: 'NJ', issued: new Date(2026, 7, 3) })
    expect(saved).toEqual({ id: 'INV-2026-0801', refused: null })
    const inv = must(invoicesNow().find((i) => i.id === saved.id), 'issued')
    expect(inv).toMatchObject({ orders: before.unbilled, amt: before.unbilledAmt, st: 'open', paid: 0 })
    expect(inv.lines?.reduce((a, l) => a + l.qty, 0)).toBe(before.unbilled)
    const after = clientFigures(client('NJ'), invoicesNow())
    expect(after).toMatchObject({ unbilled: 0, unbilledAmt: 0, invoiced: before.invoiced + inv.amt, invoices: before.invoices + 1, orders: before.orders })
  })

  it('refuses a client with nothing delivered waiting', () => {
    expect(issueInvoice(BILLING, { cl: 'NJ', issued: new Date(2026, 6, 31) }).refused).toBe('NJ already has INV-2026-0417 for Jul 2026 — record a payment against it, or choose another month.')
    expect(issueInvoice(BILLING, { cl: 'NJ', issued: new Date(2026, 1, 27) }).refused).toBe('NJ has no delivered orders waiting for an invoice up to 02/27/2026.')
  })

  it('refuses anyone without “pricing”', () => {
    expect(issueInvoice(LEAD, { cl: 'NJ', issued: now() }).refused).toMatch(/needs permission to see pricing and invoices/)
  })
})

describe('payments, ageing and the statement', () => {
  it('keeps each payment with its day and reference, and moves part paid to paid', () => {
    const id = must(issueInvoice(BILLING, { cl: 'CSS', issued: now() }).id, 'issued')
    const amt = must(invoicesNow().find((i) => i.id === id), id).amt
    expect(recordPayment(BILLING, id, 500, new Date(2026, 7, 3), 'ACH 1188')).toBeNull()
    expect(invoicesNow().find((i) => i.id === id)).toMatchObject({ paid: 500, st: 'part' })
    expect(recordPayment(BILLING, id, amt - 500)).toBeNull()
    expect(invoicesNow().find((i) => i.id === id)?.st).toBe('paid')
    expect(invoiceStore.get().payments.filter((p) => p.inv === id).map((p) => p.ref)).toEqual(['ACH 1188', ''])
  })

  it('buckets what is owed by days past due', () => {
    expect([0, 1, 30, 31, 61, 91].map(bucketOf)).toEqual(['Not yet due', '1–30 days', '1–30 days', '31–60 days', '61–90 days', 'Over 90 days'])
    const rows = ageing(invoicesNow(), currentClients())
    const total = ageTotal(rows)
    expect(total.total).toBe(billingGlance(currentClients(), invoicesNow()).outstanding)
    expect(rows.find((r) => r.cl === 'MGR')?.owed['Not yet due']).toBe(13945.9)
    expect(rows.find((r) => r.cl === 'CSS')?.owed['31–60 days']).toBe(3939.28)
    expect(rows.find((r) => r.cl === 'NTC')?.owed['Over 90 days']).toBe(2.35)
  })

  it('ends a client’s statement on what the client owes', () => {
    const before = clientFigures(client('NJ'), invoicesNow()).outstanding
    expect(recordPayment(BILLING, 'INV-2026-0417', 100, now(), 'chk 42')).toBeNull()
    const s = statementOf(client('NJ'), invoicesNow(), invoiceStore.get().payments, now())
    expect(s.owed).toBe(Math.round((before - 100) * 100) / 100)
    expect(s.lines.at(-1)).toMatchObject({ what: 'Payment on INV-2026-0417 · chk 42', credit: 100 })
    expect(s.open.every((o) => o.late > 0)).toBe(true)
    expect(s.overdue).toBe(s.owed)
  })
})

describe('a client’s prices', () => {
  it('falls back to the catalogue and takes an override from someone with pricing', () => {
    expect(priceFor('MGR', 'COS')).toBe(standardPrice('COS'))
    expect(setClientPrice(BILLING, 'MGR', 'COS', 19)).toBeNull()
    expect(priceFor('MGR', 'COS')).toBe(19)
    expect(priceFor('CSS', 'COS')).toBe(standardPrice('COS'))
    expect(setClientPrice(BILLING, 'MGR', 'COS', null)).toBeNull()
    expect(priceFor('MGR', 'COS')).toBe(standardPrice('COS'))
  })

  it('refuses a lead, a zero price and an unknown product', () => {
    expect(setClientPrice(LEAD, 'MGR', 'COS', 19)).toMatch(/needs permission to see pricing/)
    expect(setClientPrice(BILLING, 'MGR', 'COS', 0)).toMatch(/above zero/)
    expect(setClientPrice(BILLING, 'MGR', 'NOPE', 5)).toBe('Choose a product from the catalogue.')
  })
})
