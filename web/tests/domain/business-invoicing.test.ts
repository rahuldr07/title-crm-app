import { describe, expect, it } from 'vitest'
import { invoicesNow } from '@/domain/invoices/invoices'
import { currentClients } from '@/domain/company/clients'
import { statusPills, toBillRows } from '@/features/business/invoicing/invoiceView'
import { codeOf } from '@/features/business/clients/detail/leadDetail'
import { agoText } from '@/features/business/clients/leadAgo'

describe('the To bill list', () => {
  it('puts the clients that can be invoiced now first, each with its oldest delivery waiting', () => {
    const rows = toBillRows(currentClients(), invoicesNow())
    expect(rows.map((r) => r.c.n)).toEqual(['CSS', 'NJ', 'NTC', 'Morris James', 'MGR'])
    expect(rows.filter((r) => !r.why)).toHaveLength(4)
    expect(rows.every((r) => r.oldest instanceof Date && r.oldest <= new Date(2026, 7, 3, 23))).toBe(true)
  })
})

describe('the register’s status pills', () => {
  it('leave out a status nobody is in, unless it is the one picked', () => {
    const all = invoicesNow()
    const keys = (active: string) => statusPills(all, active).map(([k]) => k)
    const empty = ['open', 'part', 'overdue', 'paid'].filter((k) => !all.some((i) => i.st === k))
    expect(empty.length).toBeGreaterThan(0)
    for (const k of empty) {
      expect(keys('all')).not.toContain(k)
      expect(keys(k)).toContain(k)
    }
    expect(keys('all')[0]).toBe('all')
  })
})

describe('a won lead’s client draft', () => {
  it('drafts the code from the name’s initials, skipping the small words', () => {
    expect(codeOf('Barrett Chase LLP')).toBe('BCL')
    expect(codeOf('Maverick Title of Texas')).toBe('MTT')
    expect(codeOf('The Very Long Name Of A Title Abstract Company')).toBe('VLNATA')
  })

  it('says today and yesterday rather than 0 or 1 days ago', () => {
    expect([0, 1, 5].map(agoText)).toEqual(['today', 'yesterday', '5 days ago'])
  })
})
