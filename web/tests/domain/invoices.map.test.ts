import { describe, expect, it, vi } from 'vitest'
import {
  actionsFor,
  cellOf,
  creditProblem,
  exceeds,
  fromCents,
  groupUnbilled,
  invoiceName,
  isPositive,
  owes,
  paymentProblem,
  STATUS_LABEL,
  sumMoney,
  toCents,
  totalsOf,
} from '@/domain/invoices/invoices.map'
import { invoiceParams } from '@/domain/invoices/invoicesQuery'
import { billingSearch, invoiceQueryOf } from '@/features/business/invoicing/billingSearch'
import { invoiceRefusal } from '@/domain/invoices/invoiceBook'
import { fetchInvoices, type WireInvoice, type WireUnbilled } from '@/domain/invoices/invoices.api'
import { json, serve } from '../lib/serve'

const inv = (over: Partial<WireInvoice> = {}): WireInvoice => ({
  id: 'i1',
  number: 'INV-2026-07-0001',
  client_id: 'c1',
  client_code: 'MER',
  client_name: 'Meridian',
  period_month: '2026-07',
  month: '2026-07',
  issued_on: '2026-08-01',
  due_on: '2026-08-31',
  status: 'issued',
  line_count: 2,
  subtotal: '300.00',
  total: '300.00',
  paid: '0.00',
  credited: '0.00',
  outstanding: '300.00',
  voided_at: null,
  ...over,
})

describe('money in cents', () => {
  it('adds decimal strings without float drift', () => {
    expect(sumMoney(['0.10', '0.20'])).toBe('0.30')
    expect(sumMoney(['1234567890.99', '0.01'])).toBe('1234567891.00')
    expect(sumMoney([])).toBe('0.00')
    expect(fromCents(toCents('-5.5'))).toBe('-5.50')
  })
  it('compares an amount with what is owed', () => {
    expect(exceeds('300.01', '300.00')).toBe(true)
    expect(exceeds('300.00', '300.00')).toBe(false)
    expect(isPositive('0.00')).toBe(false)
    expect(isPositive('0.01')).toBe(true)
  })
})

describe('invoice facts', () => {
  it('names a draft by client and month until it has a number', () => {
    expect(invoiceName(inv())).toBe('INV-2026-07-0001')
    expect(invoiceName(inv({ number: null }))).toBe('Draft · MER · 2026-07')
  })
  it('offers the actions each status allows', () => {
    expect(actionsFor(inv({ status: 'draft' }))).toEqual({ issue: true, void: true, pay: false, credit: false })
    expect(actionsFor(inv())).toEqual({ issue: false, void: false, pay: true, credit: true })
    expect(actionsFor(inv({ status: 'paid', outstanding: '0.00' }))).toEqual({ issue: false, void: false, pay: false, credit: false })
    expect(owes(inv({ status: 'void' }))).toBe(false)
  })
  it('totals only issued invoices', () => {
    const list = [inv(), inv({ id: 'i2', status: 'overdue', total: '100.00', outstanding: '100.00' }), inv({ id: 'i3', status: 'draft', total: '999.00' }), inv({ id: 'i4', status: 'paid', total: '50.00', paid: '50.00', outstanding: '0.00' })]
    expect(totalsOf(list)).toEqual({ invoiced: '450.00', paid: '50.00', outstanding: '400.00', overdue: '100.00' })
  })
  it('words an invoice query for the server, leaving out what is not set and a search under two characters', () => {
    const q = { status: 'all', client: 'c1', month: '2026-07', q: ' a ', sort: 'owed', dir: 'asc', offset: 0, limit: 25 } as const
    expect(invoiceParams(q).toString()).toBe('sort=owed&dir=asc&client_id=c1&month=2026-07&limit=25')
    expect(invoiceParams({ ...q, status: 'overdue', client: '', month: '', q: 'mer', sort: 'total', dir: 'desc', offset: 50, limit: 400 }).toString()).toBe('sort=total&dir=desc&status=overdue&q=mer&limit=100&offset=50')
    expect(invoiceParams(q, false).has('limit')).toBe(false)
  })
  it('reads the address into an invoice query and reads digits as text', () => {
    expect(billingSearch({ p: 3, q: 41, st: 'paid', x: 'y' })).toEqual({ p: '3', q: '41', st: 'paid' })
    expect(invoiceQueryOf({ st: 'bogus', sort: 'bogus', dir: 'desc', p: '3', cl: 'c1' }, 25)).toMatchObject({ status: 'all', sort: 'owed', dir: 'desc', offset: 50, client: 'c1' })
  })
  it('reads a credited invoice, labels and counts it', async () => {
    serve(json([inv({ status: 'credited', credited: '300.00', outstanding: '0.00' })]))
    const list = await fetchInvoices()
    vi.unstubAllGlobals()
    expect(STATUS_LABEL.credited[0]).toBe('Credited')
    expect(owes(list[0] ?? inv())).toBe(false)
  })
})

describe('unbilled grouping', () => {
  const o = (over: Partial<WireUnbilled>): WireUnbilled => ({ order_id: 'o', number: 'ORD-1', client_id: 'c1', client_code: 'MER', client_name: 'Meridian', invoices_every_order: false, client_file_number: null, delivered_at: '', month: '2026-07', fee: '100.00', ...over })
  it('groups by client then month and totals the fees', () => {
    const groups = groupUnbilled([o({}), o({ order_id: 'p', fee: '0.05' }), o({ order_id: 'q', month: '2026-06' }), o({ order_id: 'r', client_id: 'c0', client_name: 'Alpha' })])
    expect(groups.map((g) => g.name)).toEqual(['Alpha', 'Meridian'])
    const m = groups[1]
    expect(m?.months.map((x) => [x.month, x.total])).toEqual([['2026-06', '100.00'], ['2026-07', '100.05']])
  })
})

describe('matrix cell', () => {
  it('finds the cell or nothing', () => {
    const m = { cells: [{ client_id: 'c1', month: '2026-07', invoices: 2, amount: '10.00' }] }
    expect(cellOf(m, 'c1', '2026-07')).toEqual({ invoices: 2, amount: '10.00' })
    expect(cellOf(m, 'c1', '2026-06')).toBeNull()
  })
})

describe('form checks', () => {
  it('checks a payment against dollars, cents and the balance', () => {
    expect(paymentProblem('abc', '10.00')).toMatch(/dollars and cents/)
    expect(paymentProblem('0.00', '10.00')).toMatch(/above zero/)
    expect(paymentProblem('10.01', '10.00')).toMatch(/more than/)
    expect(paymentProblem('10.00', '10.00')).toBeNull()
  })
  it('needs a reason for a credit note and lets the amount be empty', () => {
    expect(creditProblem('', ' ', '10.00')).toMatch(/reason/)
    expect(creditProblem('', 'goodwill', '10.00')).toBeNull()
    expect(creditProblem('11.00', 'goodwill', '10.00')).toMatch(/more than/)
  })
})

describe('invoiceRefusal', () => {
  const book = { server: true, caps: { view: true, manage: true, record: true, priced: true }, unread: [] as never[] }
  it('needs pricing, then the capability, then a readable register', () => {
    expect(invoiceRefusal({ ...book, caps: { ...book.caps, priced: false } }, 'manage', 'Issuing')).toMatch(/pricing/)
    expect(invoiceRefusal({ ...book, caps: { ...book.caps, record: false } }, 'record', 'Recording a payment')).toMatch(/record payments/)
    expect(invoiceRefusal({ ...book, unread: ['invoices'] }, 'manage', 'Issuing')).toMatch(/could not be read/)
    expect(invoiceRefusal(book, 'manage', 'Issuing')).toBeNull()
  })
})
