import { describe, expect, it } from 'vitest'
import { invoicesNow } from '@/domain/invoices/invoices'
import { issueInvoice } from '@/domain/invoices/invoiceWrites'
import { orderAsEdited, orderById } from '@/domain/orders/orders'
import { setOrderField } from '@/domain/orders/orderWrites'
import { setClock } from './clock'
import { must } from './must'

const ADMIN = { id: 'hw', r: 'admin', n: 'Harry Whitfield' }

describe('an order already on an invoice', () => {
  it('keeps the product it was billed at, and says which invoice holds it', () => {
    setClock(() => new Date(2026, 8, 3, 12))
    const { id: inv } = issueInvoice(ADMIN, { cl: 'NTC', issued: new Date(2026, 8, 3, 12) })
    const billed = must(invoicesNow().find((i) => i.id === inv)?.ids?.[0], 'an order the invoice billed')
    const before = orderAsEdited(must(orderById(billed), 'the order')).pr
    expect(setOrderField(ADMIN, billed, 'pr', before === 'COS' ? 'LIEN' : 'COS')).toMatch(new RegExp(`billed on ${must(inv, 'the invoice')}`))
    expect(orderAsEdited(must(orderById(billed), 'the order')).pr).toBe(before)
  })
})
