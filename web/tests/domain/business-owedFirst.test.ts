import { describe, expect, it } from 'vitest'
import { balance, invoicesNow } from '@/domain/invoices/invoices'
import { currentClients } from '@/domain/company/clients'
import { owedFirst } from '@/shared/editors/invoices/owedFirst'

describe('the invoice register’s order', () => {
  it('lists what is owed first, the longest overdue on top, then settled invoices newest first', () => {
    const rows = owedFirst(invoicesNow(), currentClients())
    const owing = rows.findLastIndex((i) => balance(i) > 0)
    expect(rows.slice(0, owing + 1).every((i) => balance(i) > 0)).toBe(true)
    expect(rows.slice(owing + 1).every((i) => balance(i) <= 0)).toBe(true)
    expect(rows.slice(0, rows.filter((i) => i.st === 'overdue').length).every((i) => i.st === 'overdue')).toBe(true)
    expect(rows[0]?.id).toBe('INV-2026-0427')
    expect(rows.at(owing)?.id).toBe('INV-2026-0406')
    expect(rows[owing + 1]?.issued).toEqual(new Date(2026, 5, 1))
  })
})
