import type { InvoiceStatus } from './invoices.api'

export type InvoiceSort = 'owed' | 'number' | 'client' | 'month' | 'issued' | 'due' | 'total' | 'outstanding'

export interface InvoicesQuery {
  status: InvoiceStatus | 'all'
  client: string
  month: string
  q: string
  sort: InvoiceSort
  dir: 'asc' | 'desc'
  offset: number
  limit: number
  monthTo?: string
}

const MIN_SEARCH = 2

export function invoiceParams(q: InvoicesQuery, paging = true): URLSearchParams {
  const p = new URLSearchParams({ sort: q.sort, dir: q.dir })
  if (q.status !== 'all') p.set('status', q.status)
  if (q.client) p.set('client_id', q.client)
  if (q.month) p.set('month', q.month)
  if (q.monthTo) p.set('month_to', q.monthTo)
  if (q.q.trim().length >= MIN_SEARCH) p.set('q', q.q.trim())
  if (paging) {
    p.set('limit', String(Math.min(q.limit, 100)))
    if (q.offset > 0) p.set('offset', String(q.offset))
  }
  return p
}
