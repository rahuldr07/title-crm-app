import { describe, expect, it } from 'vitest'
import {
  EMPTY_RANGE,
  invoiceMonths,
  balance,
  inRange,
  invoicesNow,
  monthInRange,
  normalise,
  outstandingOf,
  rangeForMonth,
  rangeMonth,
  unbilledOrders,
  sumBy,
} from '@/domain/invoices/invoices'
import { parseIso } from '@/shared/lib/format'
import { INVOICES } from '@/data/business'
import { CLIENTS } from '@/data/catalog'
import { saveClient } from '@/domain/company/clients'
import { recordPayment } from '@/domain/invoices/invoiceWrites'
import { must } from './must'
import { setClock } from './clock'

const BILLING = { id: 'hw', r: 'admin' }
const INVOICE_MONTHS = invoiceMonths(INVOICES)

describe('a month’s bounds', () => {
  it('reads the label rather than the month’s position in the register', () => {
    expect(rangeForMonth('Jan 2027')).toEqual({ from: '2027-01-01', to: '2027-01-31' })
    expect(rangeForMonth('Dec 2025')).toEqual({ from: '2025-12-01', to: '2025-12-31' })
  })

  it('gets February right in a leap year and out of one', () => {
    expect(rangeForMonth('Feb 2028')).toEqual({ from: '2028-02-01', to: '2028-02-29' })
    expect(rangeForMonth('Feb 2027')).toEqual({ from: '2027-02-01', to: '2027-02-28' })
  })

  it('answers nothing for a label that is not a month', () => {
    expect(rangeForMonth('custom')).toEqual(EMPTY_RANGE)
    expect(rangeForMonth('Smarch 2026')).toEqual({ from: '', to: '' })
  })

  it('covers every invoice in the month it is labelled with', () => {
    for (const m of INVOICE_MONTHS) {
      for (const i of INVOICES.filter((x) => x.m === m)) {
        expect(inRange(i, rangeForMonth(m)), `${i.id} falls outside ${m}`).toBe(true)
      }
    }
  })
})

describe('the two faces of the filter', () => {
  it('round-trips every month through its range and back', () => {
    for (const m of INVOICE_MONTHS) expect(rangeMonth(rangeForMonth(m), INVOICE_MONTHS)).toBe(m)
  })

  it('calls no dates “all”, and dates matching no month “custom”', () => {
    expect(rangeMonth(EMPTY_RANGE, INVOICE_MONTHS)).toBe('all')
    expect(rangeMonth({ from: '2026-03-04', to: '2026-03-09' }, INVOICE_MONTHS)).toBe('custom')
  })

  it('clears the dates for “all” rather than widening them to cover everything', () => {
    expect(rangeForMonth('all')).toEqual(EMPTY_RANGE)
  })

  it('swaps reversed dates instead of matching nothing', () => {
    expect(normalise({ from: '2026-06-30', to: '2026-06-01' })).toEqual({
      from: '2026-06-01',
      to: '2026-06-30',
    })
  })

  it('keeps a month’s column while the range still touches it', () => {
    const first = must(INVOICE_MONTHS[0], 'a first invoice month')
    const last = must(INVOICE_MONTHS.at(-1), 'a last invoice month')
    expect(monthInRange(first, rangeForMonth(first))).toBe(true)
    expect(monthInRange(first, rangeForMonth(last))).toBe(false)
    expect(monthInRange(first, EMPTY_RANGE)).toBe(true)
  })
})

describe('filtering on the issue date', () => {
  it('takes everything when both ends are open', () => {
    expect(INVOICES.every((i) => inRange(i, EMPTY_RANGE))).toBe(true)
  })

  it('treats an open end as open, not as today', () => {
    const latest = INVOICES.reduce((a, b) => (a.issued > b.issued ? a : b))
    expect(inRange(latest, { from: null, to: null })).toBe(true)
    expect(inRange(latest, { from: '2020-01-01', to: null })).toBe(true)
  })

  it('includes an invoice issued on the closing day itself', () => {
    const i = must(INVOICES[0], 'a seeded invoice')
    const day = i.issued
    const stamp = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`
    expect(inRange(i, { from: stamp, to: stamp })).toBe(true)
    expect(parseIso(stamp).getDate()).toBe(day.getDate())
  })
})

describe('the money', () => {
  it('never leaves a balance a penny off its own invoice', () => {
    for (const i of INVOICES) expect(balance(i)).toBe(Math.round((i.amt - i.paid) * 100) / 100)
  })

  it('adds a set of invoices up the same way whether summed or subtracted', () => {
    expect(outstandingOf(INVOICES)).toBe(
      Math.round((sumBy(INVOICES, 'amt') - sumBy(INVOICES, 'paid')) * 100) / 100,
    )
  })

  it('never reports an invoice as paid beyond its own amount', () => {
    for (const i of INVOICES) expect(i.paid).toBeLessThanOrEqual(i.amt)
  })
})

describe('an invoice’s status', () => {
  const NET_30 = 'INV-2026-0411'
  const PER_ORDER = 'INV-2026-0429'
  const statusOn = (id: string, day: Date) => {
    setClock(() => day)
    return must(invoicesNow().find((i) => i.id === id), id).st
  }
  const pay = (amount: number) => expect(recordPayment(BILLING, NET_30, amount)).toBeNull()
  const at = (d: number, m = 7) => new Date(2026, m, d, 12)

  it('starts from an unpaid invoice issued on 1 July', () => {
    for (const id of [NET_30, PER_ORDER]) {
      expect(INVOICES.find((i) => i.id === id)).toMatchObject({ issued: new Date(2026, 6, 1), paid: 0 })
    }
  })

  it('is paid once nothing is owed, however late it was', () => {
    pay(balance(must(INVOICES.find((i) => i.id === NET_30), NET_30)))
    expect(statusOn(NET_30, at(3))).toBe('paid')
  })

  it('is overdue after the terms run out, even when part paid', () => {
    pay(400)
    expect(statusOn(NET_30, at(3))).toBe('overdue')
  })

  it('is part paid while still inside its terms', () => {
    pay(400)
    expect(statusOn(NET_30, at(20, 6))).toBe('part')
  })

  it('is open while unpaid and inside its terms', () => {
    expect(statusOn(NET_30, at(20, 6))).toBe('open')
  })

  it('is not overdue on its last day of terms', () => {
    expect(statusOn(NET_30, new Date(2026, 6, 31, 23, 59))).toBe('open')
    expect(statusOn(NET_30, new Date(2026, 7, 1, 0, 1))).toBe('overdue')
  })

  it('reads the number of days from the terms', () => {
    expect(statusOn(NET_30, at(17, 6))).toBe('open')
    const css = must(CLIENTS.find((c) => c.n === 'CSS'), 'CSS')
    expect(saveClient(BILLING, { ...css, terms: 'Net 15' }, 'CSS')).toBeNull()
    expect(statusOn(NET_30, at(17, 6))).toBe('overdue')
  })

  it('treats terms with no days as due on the day it was issued', () => {
    expect(statusOn(PER_ORDER, new Date(2026, 6, 1, 18))).toBe('open')
    expect(statusOn(PER_ORDER, at(2, 6))).toBe('overdue')
  })
})

describe('the register on the pinned day', () => {
  const owed = (st: string) =>
    invoicesNow()
      .filter((i) => i.st === st)
      .reduce((a, i) => a + balance(i), 0)

  it('shows MGR’s July invoice as overdue, not part paid', () => {
    expect(invoicesNow().find((i) => i.id === 'INV-2026-0405')?.st).toBe('overdue')
  })

  it('counts more than $20k as overdue', () => {
    expect(owed('overdue')).toBeGreaterThan(20_000)
  })

  it('follows a change to the client’s terms', () => {
    const mgr = CLIENTS.find((c) => c.n === 'MGR')!
    saveClient(BILLING, { ...mgr, terms: 'Net 60' }, 'MGR')
    expect(invoicesNow().find((i) => i.id === 'INV-2026-0405')?.st).toBe('part')
  })

  it('leaves the seed register untouched', () => {
    const before = INVOICES.map((i) => i.st)
    invoicesNow()
    expect(INVOICES.map((i) => i.st)).toEqual(before)
  })
})

describe('orders with no invoice', () => {
  it('is none when the invoices bill every order', () => {
    const mgr = CLIENTS.find((c) => c.n === 'MGR')!
    expect(unbilledOrders(mgr, invoicesNow())).toBe(0)
  })

  it('counts what the invoices leave out', () => {
    const mgr = CLIENTS.find((c) => c.n === 'MGR')!
    expect(unbilledOrders({ ...mgr, orders: (mgr.orders ?? 0) + 7 }, invoicesNow())).toBe(7)
  })
})

describe('recording a payment', () => {
  const july = () => invoicesNow().find((i) => i.id === 'INV-2026-0405')!

  it('takes it off what is owed', () => {
    const before = balance(july())
    expect(recordPayment(BILLING, 'INV-2026-0405', 5000)).toBeNull()
    expect(balance(july())).toBeCloseTo(before - 5000, 2)
  })

  it('settles the invoice when it covers the balance', () => {
    recordPayment(BILLING, 'INV-2026-0405', balance(july()))
    expect(july().st).toBe('paid')
  })

  it('refuses more than is owed', () => {
    expect(recordPayment(BILLING, 'INV-2026-0405', balance(july()) + 1)).toMatch(/more than/i)
    expect(july().st).toBe('overdue')
  })

  it('refuses nothing, or less than nothing', () => {
    expect(recordPayment(BILLING, 'INV-2026-0405', 0)).toMatch(/above zero/i)
  })

  it('leaves the bundled register alone', () => {
    recordPayment(BILLING, 'INV-2026-0405', 100)
    expect(INVOICES.find((i) => i.id === 'INV-2026-0405')!.paid).toBe(9629.9)
  })

  it('refuses anyone without “pricing”, whatever screen they reached it from', () => {
    const before = balance(july())
    expect(recordPayment({ id: 'sk', r: 'lead' }, 'INV-2026-0405', 100)).toMatch(/needs permission to see pricing and invoices/)
    expect(balance(july())).toBe(before)
  })
})
