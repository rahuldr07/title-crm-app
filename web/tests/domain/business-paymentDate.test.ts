import { describe, expect, it } from 'vitest'
import { invoiceStore } from '@/domain/invoices/invoiceStore'
import { invoicesNow } from '@/domain/invoices/invoices'
import { recordPayment } from '@/domain/invoices/invoiceWrites'
import { must } from './must'

const BILLING = { id: 'hw', r: 'admin' }
const ID = 'INV-2026-0405'
const issued = () => must(invoicesNow().find((i) => i.id === ID), ID).issued

describe('the day a payment was received', () => {
  it('is kept with the invoice', () => {
    const on = new Date(2026, 7, 1)
    expect(recordPayment(BILLING, ID, 100, on)).toBeNull()
    expect(invoiceStore.get().payments.at(-1)).toMatchObject({ inv: ID, amt: 100, on })
  })

  it('cannot be after today', () => {
    expect(recordPayment(BILLING, ID, 100, new Date(2026, 7, 4))).toBe('A payment cannot be received after today, 08/03/2026.')
  })

  it('cannot be before the invoice was issued', () => {
    const before = new Date(issued())
    before.setDate(before.getDate() - 1)
    expect(recordPayment(BILLING, ID, 100, before)).toMatch(/^A payment cannot be received before INV-2026-0405 was issued/)
  })

  it('names the balance in dollars when it is too much', () => {
    expect(recordPayment(BILLING, ID, 1e9)).toMatch(/^That is more than the \$[\d,]+\.\d\d still owed on INV-2026-0405\.$/)
  })
})
