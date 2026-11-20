import { useMemo } from 'react'
import { keepPreviousData, useInfiniteQuery, useQuery } from '@tanstack/react-query'
import { useSession } from '@/domain/auth/SessionProvider'
import { fetchAgeing, fetchInvoiceList, type WireAgeRow, type WireInvoice } from '@/domain/invoices/invoices.api'
import { invoiceParams, type InvoicesQuery } from '@/domain/invoices/invoicesQuery'

export interface InvoiceList {
  rows: WireInvoice[]
  total: number
  totals: { billed: string; paid: string; due: string } | undefined
  counts: Record<string, number> | undefined
  loading: boolean
  fetching: boolean
  failed: boolean
  retry: () => void
  more: (() => void) | undefined
}

const STALE_MS = 15_000

export function useInvoiceList(query: InvoicesQuery, grows: boolean): InvoiceList {
  const { account } = useSession()
  const who = [account?.account_id, account?.tenant_id]
  const key = JSON.stringify(query)
  const read = useInfiniteQuery({
    queryKey: ['invoices', 'list', ...who, key, grows],
    queryFn: ({ pageParam }) => fetchInvoiceList(invoiceParams({ ...query, offset: pageParam })),
    initialPageParam: query.offset,
    getNextPageParam: (last, all) => {
      const loaded = query.offset + all.reduce((n, p) => n + p.rows.length, 0)
      return grows && loaded < last.total ? loaded : undefined
    },
    placeholderData: keepPreviousData,
    retry: false,
    staleTime: STALE_MS,
  })
  const pages = read.data?.pages
  const rows = useMemo(() => pages?.flatMap((p) => p.rows) ?? [], [pages])
  const last = pages?.[pages.length - 1]
  return {
    rows,
    total: last?.total ?? 0,
    totals: last?.totals,
    counts: pages?.[0]?.counts,
    loading: read.isPending,
    fetching: read.isFetching,
    failed: read.isError,
    retry: () => void read.refetch(),
    more: read.hasNextPage ? () => { if (!read.isFetchingNextPage) void read.fetchNextPage() } : undefined,
  }
}

export interface BillingMonthRows {
  drafts: WireInvoice[]
  month: WireInvoice[]
  overdue: WireInvoice[]
  billed: string
  paid: string
  live: number
  payCount: number
  overdueCount: number
  overdueDue: string
  loading: boolean
  failed: boolean
}

const WHOLE = { status: 'all', client: '', month: '', q: '', sort: 'owed', dir: 'asc', offset: 0, limit: 100 } as const

const before = (month: string): string => {
  const [y, m] = month.split('-').map(Number)
  const at = new Date(Date.UTC(y ?? 1970, (m ?? 1) - 2, 1))
  return `${at.getUTCFullYear()}-${String(at.getUTCMonth() + 1).padStart(2, '0')}`
}

export function useBillingMonth(month: string): BillingMonthRows {
  const { account } = useSession()
  const who = ['invoices', 'month', account?.account_id, account?.tenant_id, month]
  const read = (name: string, q: InvoicesQuery) => ({ queryKey: [...who, name], queryFn: () => fetchInvoiceList(invoiceParams(q)), retry: false, staleTime: STALE_MS })
  const drafts = useQuery(read('drafts', { ...WHOLE, status: 'draft' }))
  const inMonth = useQuery(read('month', { ...WHOLE, month }))
  const overdue = useQuery(read('overdue', { ...WHOLE, status: 'overdue', monthTo: before(month) }))
  const c = inMonth.data?.counts
  return {
    drafts: (drafts.data?.rows ?? []).filter((i) => i.month === month || i.month === null),
    month: inMonth.data?.rows ?? [],
    overdue: overdue.data?.rows ?? [],
    billed: inMonth.data?.totals.billed ?? '0.00',
    paid: inMonth.data?.totals.paid ?? '0.00',
    live: (c?.all ?? 0) - (c?.draft ?? 0) - (c?.void ?? 0),
    payCount: (c?.issued ?? 0) + (c?.partly_paid ?? 0) + (c?.overdue ?? 0),
    overdueCount: overdue.data?.total ?? 0,
    overdueDue: overdue.data?.totals.due ?? '0.00',
    loading: drafts.isPending || inMonth.isPending || overdue.isPending,
    failed: drafts.isError || inMonth.isError || overdue.isError,
  }
}

export function useAgeing(): { rows: WireAgeRow[] | undefined; failed: boolean } {
  const { account } = useSession()
  const read = useQuery({ queryKey: ['invoices', 'ageing', account?.account_id, account?.tenant_id], queryFn: fetchAgeing, retry: false, staleTime: STALE_MS })
  return { rows: read.data?.rows, failed: read.isError }
}
