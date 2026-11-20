import type { InvoiceStatus } from '@/domain/invoices/invoices.api'
import type { InvoiceSort, InvoicesQuery } from '@/domain/invoices/invoicesQuery'

export type BillingSearch = { m?: string; view?: string; tab?: string; by?: string; st?: string; cl?: string; mo?: string; q?: string; sort?: string; dir?: string; p?: string }

const KEYS: readonly (keyof BillingSearch)[] = ['m', 'view', 'tab', 'by', 'st', 'cl', 'mo', 'q', 'sort', 'dir', 'p']

const textOf = (v: unknown): string | undefined => {
  const t = typeof v === 'number' ? String(v) : v
  return typeof t === 'string' && t ? t : undefined
}

export const billingSearch = (s: Record<string, unknown>): BillingSearch =>
  Object.fromEntries(KEYS.flatMap((k) => {
    const t = textOf(s[k])
    return t ? [[k, t]] : []
  }))

export const STATUSES: readonly InvoiceStatus[] = ['draft', 'issued', 'partly_paid', 'overdue', 'paid', 'credited', 'void']

const SORTS: readonly InvoiceSort[] = ['number', 'client', 'month', 'issued', 'due', 'total', 'outstanding']

export const invoiceQueryOf = (s: BillingSearch, size: number): InvoicesQuery => {
  const sort = SORTS.find((k) => k === s.sort) ?? 'owed'
  return {
    status: STATUSES.find((k) => k === s.st) ?? 'all',
    client: s.cl ?? '',
    month: s.mo ?? '',
    q: s.q ?? '',
    sort,
    dir: s.dir === 'desc' ? 'desc' : 'asc',
    offset: (Math.max(1, Number(s.p) || 1) - 1) * size,
    limit: size,
  }
}
