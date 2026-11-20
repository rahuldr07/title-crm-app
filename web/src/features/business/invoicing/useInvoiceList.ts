import { useMemo } from 'react'
import { keepPreviousData, useInfiniteQuery } from '@tanstack/react-query'
import { useSession } from '@/domain/auth/SessionProvider'
import { fetchInvoiceList, type WireInvoice } from '@/domain/invoices/invoices.api'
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
  const key = JSON.stringify({ ...query, offset: grows ? 0 : query.offset })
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
