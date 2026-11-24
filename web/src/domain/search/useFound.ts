import { useCallback } from 'react'
import { keepPreviousData, useQueries, useQuery } from '@tanstack/react-query'
import { useSession } from '@/domain/auth/SessionProvider'
import { statusKey } from '@/domain/clients/clients.map'
import { statusName, useStatuses } from '@/domain/company/statuses'
import { MIN_SEARCH } from '@/domain/orders/ordersQuery'
import { totalOf, type Found } from './search'
import { fetchSearch, foundOf, searchParams } from './search.api'
import type { Chip, Reading } from './searchWords'

const READ = { retry: false, staleTime: 30_000 }

function useAsk(): { server: boolean; key: (r: Reading) => unknown[]; of: (wire: Parameters<typeof foundOf>[0]) => Found } {
  const { account, authState, can } = useSession()
  const statuses = useStatuses()
  const pricing = can('pricing')
  const of = useCallback((wire: Parameters<typeof foundOf>[0]) => foundOf(wire, { stage: (code) => statusName(statusKey(code), statuses), pricing }), [statuses, pricing])
  return {
    server: account !== null && authState === 'authenticated',
    key: (r) => ['search', account?.account_id, account?.tenant_id, searchParams(r).toString()],
    of,
  }
}

export function useFound(r: Reading, on = true): { found: Found | null; pending: boolean; offline: boolean } {
  const ask = useAsk()
  const enabled = on && ask.server && r.q.length >= MIN_SEARCH
  const read = useQuery({ queryKey: ask.key(r), queryFn: () => fetchSearch(searchParams(r)), select: ask.of, placeholderData: keepPreviousData, enabled, ...READ })
  return { found: enabled ? (read.data ?? null) : null, pending: enabled && read.isFetching, offline: ask.server && r.q.length >= MIN_SEARCH && (navigator.onLine === false || read.isError) }
}

export function useFoundWithout(variants: readonly { chip: Chip; read: Reading }[], on: boolean): { chip: Chip; total: number }[] {
  const ask = useAsk()
  const totals = useQueries({
    queries: variants.map((v) => ({ queryKey: ask.key(v.read), queryFn: () => fetchSearch(searchParams(v.read)), select: (w: Parameters<typeof ask.of>[0]) => totalOf(ask.of(w)), enabled: on && ask.server && v.read.q.length >= MIN_SEARCH, ...READ })),
  })
  return variants.map((v, i) => ({ chip: v.chip, total: totals[i]?.data ?? 0 }))
}
